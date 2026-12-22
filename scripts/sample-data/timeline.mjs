// Plays the plan through the API's own use cases with the clock set back, oldest day first.
//
// Nothing here writes asset, assignment, return, transfer, maintenance or audit rows itself, so
// the sample data obeys the same rules, and has the same history, as data entered in the app.
import { randomUUID } from 'node:crypto';
import { mock } from 'node:test';
import { APPROVAL_ENABLED_AGO, createRandom, daysBefore, GO_LIVE_AGO } from './plan.mjs';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const CONTRACT_DAYS = 365;
const REMINDER_HISTORY_DAYS = 180;
const ORIGIN_IP = '127.0.0.1';

const ISSUES = [
  ['Battery drains within an hour', 'Battery replaced and calibrated', 129],
  ['Screen flickers when the lid moves', 'Display cable reseated and tested', 45],
  ['Does not power on', 'Power supply replaced', 89.5],
  ['Overheats and shuts down under load', 'Fan cleaned and thermal paste renewed', 35],
  ['Connection drops several times a day', 'Network module replaced', 74],
];

/** The clock the app sees. It only moves forward, so histories are always in order. */
function createClock(startMs) {
  mock.timers.enable({ apis: ['Date'], now: startMs });
  return {
    advanceTo: (ms) => mock.timers.setTime(Math.max(ms, Date.now())),
    today: () => new Date().toISOString().slice(0, 10),
    restore: () => mock.timers.reset(),
  };
}

/** Office hours on the given day; weekend work moves to the Friday before. */
function officeTime(today, ago, random) {
  const day = new Date(`${daysBefore(today, ago)}T00:00:00Z`);
  const weekendShift = { 6: 1, 0: 2 }[day.getUTCDay()] ?? 0;
  const minutes = random.between(8 * 60, 16 * 60);
  return day.getTime() - weekendShift * DAY_MS + minutes * MINUTE_MS;
}

/**
 * Runs generators together in date order. Each one yields how many days ago its next step
 * happens, or an exact time, and continues when the clock gets there.
 */
async function runInOrder(stories, clock, today) {
  const random = createRandom(1);
  const waiting = [];
  const schedule = async (story) => {
    const { done, value } = await story.next();
    if (done) return;
    const time = typeof value === 'number' ? officeTime(today, value, random) : value.time;
    waiting.push({ time, story });
  };
  for (const story of stories) await schedule(story);
  while (waiting.length > 0) {
    let first = 0;
    for (let index = 1; index < waiting.length; index += 1) {
      if (waiting[index].time < waiting[first].time) first = index;
    }
    const [{ time, story }] = waiting.splice(first, 1);
    clock.advanceTo(time);
    await schedule(story);
  }
}

/** Signs each action with a real account, and checks the permission its endpoint would need. */
function createActors(api, adminEmail) {
  const userIds = new Map();
  const authFor = async (person) => {
    const { id, tokenVersion } = await api.prisma.user.findUniqueOrThrow({
      where: person === 'admin' ? { email: adminEmail } : { id: userIds.get(person) },
      select: { id: true, tokenVersion: true },
    });
    return api.accounts.findAuthContext(id, tokenVersion);
  };
  const act = async (person, permission, action) => {
    const auth = await authFor(person);
    if (!auth?.permissions.has(permission)) {
      throw new Error(`Sample actor ${person} lacks ${permission}`);
    }
    const origin = { traceId: randomUUID(), ipAddress: ORIGIN_IP, userAgent: 'sample-data' };
    const result = await action(auth, origin);
    // Two steps of one story never share a timestamp.
    mock.timers.setTime(Date.now() + MINUTE_MS);
    return result;
  };
  return { act, link: (person, userId) => userIds.set(person, userId) };
}

async function setUpOrganization({ api, act, link, plan, password, ids }) {
  const settings = await api.prisma.organizationSettings.findUniqueOrThrow({ where: { id: 1 } });
  await updateSettings({ api, act }, { ...settings, name: 'Sample Organization' });

  for (const { code, usefulLifeYears, residualPercent } of plan.categories) {
    const category = await api.prisma.assetCategory.findUniqueOrThrow({ where: { code } });
    ids.categories.set(code, category.id);
    const data = {
      name: category.name,
      description: category.description,
      customFieldDefinitions: [],
      defaultUsefulLifeYears: usefulLifeYears,
      defaultResidualPercent: residualPercent,
    };
    await act('admin', 'admin.categories.manage', (auth, origin) =>
      api.categories.update(auth, category.id, data, category.updatedAt.toISOString(), origin),
    );
  }
  for (const { code, name, address } of plan.locations) {
    const location = await act('admin', 'admin.locations.manage', (auth, origin) =>
      api.locations.create(auth, code, { name, address }, origin),
    );
    ids.locations.set(code, location.id);
  }
  const departments = new Map();
  for (const { code, name } of plan.departments) {
    const data = { name, description: null, managerEmployeeId: null };
    const department = await act('admin', 'admin.departments.manage', (auth, origin) =>
      api.departments.create(auth, code, data, origin),
    );
    departments.set(code, department);
    ids.departments.set(code, department.id);
  }

  // Managers first, so everybody else can report to theirs.
  const isManager = (person) => person.role === 'department_manager';
  const inOrder = [
    ...plan.employees.filter(isManager),
    ...plan.employees.filter((person) => !isManager(person)),
  ];
  for (const person of inOrder) {
    const user = await act('admin', 'admin.users.manage', (auth, origin) =>
      api.createUser.execute(
        auth,
        { email: person.email, temporaryPassword: password, roleCodes: [person.role] },
        origin,
      ),
    );
    link(person.index, user.id);
    ids.users.set(person.index, user.id);
    const manager = ids.managers.get(person.department);
    const data = {
      fullName: person.fullName,
      email: person.email,
      contactNumber: person.contactNumber,
      designation: person.designation,
      departmentId: ids.departments.get(person.department),
      locationId: ids.locations.get(person.location),
      reportingManagerId: manager === undefined ? null : ids.employees.get(manager),
      userId: user.id,
    };
    const employee = await act('admin', 'admin.employees.manage', (auth, origin) =>
      api.employees.create(auth, person.code, data, origin),
    );
    ids.employees.set(person.index, employee.id);
    if (isManager(person)) {
      ids.managers.set(person.department, person.index);
      const { id, name, updatedAt } = departments.get(person.department);
      const changes = { name, description: null, managerEmployeeId: employee.id };
      await act('admin', 'admin.departments.manage', (auth, origin) =>
        api.departments.update(auth, id, changes, updatedAt.toISOString(), origin),
      );
    }
  }
}

function updateSettings({ api, act }, settings) {
  const { name, currency, timeZone, assetTagPrefix } = settings;
  const { allocationApprovalEnabled, warrantyReminderDays, updatedAt } = settings;
  return act('admin', 'admin.settings.manage', (auth, origin) =>
    api.settings.execute(
      auth,
      {
        ...{ name, currency, timeZone, assetTagPrefix },
        ...{ allocationApprovalEnabled, warrantyReminderDays },
      },
      updatedAt.toISOString(),
      origin,
    ),
  );
}

async function* switchApprovalOn({ api, act }) {
  yield APPROVAL_ENABLED_AGO;
  const settings = await api.prisma.organizationSettings.findUniqueOrThrow({ where: { id: 1 } });
  await updateSettings({ api, act }, { ...settings, allocationApprovalEnabled: true });
}

/** The daily job, for long enough to give managers a believable inbox. */
async function* sendReminders({ api, plan, clock }) {
  for (let ago = REMINDER_HISTORY_DAYS; ago >= 1; ago -= 1) {
    yield { time: Date.parse(`${daysBefore(plan.today, ago)}T01:00:00Z`) };
    await api.reminders.run(clock.today());
  }
}

/** The steps stories are made of, bound to one asset. */
function createSteps(context, asset) {
  const { api, act, clock, ids, plan } = context;
  const random = createRandom(asset.index + 1);
  const state = { assetId: undefined, assignmentId: undefined, holder: undefined };

  const assetManagers = plan.employees.filter((person) => person.role === 'asset_manager');
  const technicians = plan.employees.filter((person) => person.role === 'it_support');
  const colleagues = plan.employees.filter(
    (person) => person.role !== 'department_manager' && !person.isLeaver,
  );
  /** Nobody may hand an asset to themselves or sign off their own return. */
  const managerOtherThan = (person) =>
    random.pick(assetManagers.filter((manager) => manager.index !== person)).index;
  const departmentOf = (person) => plan.employees[person].department;
  const approverFor = (person) => ids.managers.get(departmentOf(person));
  const sooner = (ago, low, high) => Math.max(1, ago - random.between(low, high));

  async function* register() {
    yield asset.registeredAgo;
    const input = {
      ...asset.input,
      departmentId: ids.departments.get(asset.department),
      locationId: ids.locations.get(asset.location),
    };
    const created = await act(managerOtherThan(), 'assets.manage', (auth, origin) =>
      api.assets.create(auth, ids.categories.get(asset.category), input, origin),
    );
    state.assetId = created.id;
    ids.assets.set(asset.index, created.id);
    return sooner(asset.registeredAgo, 2, 12);
  }

  async function* requestAllocation(person, ago) {
    yield ago;
    const input = {
      assetId: state.assetId,
      employeeId: ids.employees.get(person),
      allocatedOn: clock.today(),
      condition: state.assignmentId === undefined ? 'new' : 'good',
      remarks: random.pick([null, null, 'Includes charger and case', 'Replaces an older device']),
    };
    const assignment = await act(managerOtherThan(person), 'assignments.manage', (auth, origin) =>
      api.assignments.allocate(auth, input, origin),
    );
    state.assignmentId = assignment.id;
    return assignment;
  }

  async function* decideAllocation(person, action, reason, ago) {
    yield ago;
    return act(approverFor(person), 'assignments.approve', (auth, origin) =>
      api.assignments[action](auth, state.assignmentId, reason, origin),
    );
  }

  /** Allocation, approval when the organization asks for it, and receipt. Returns the next day. */
  async function* allocate(person, ago) {
    const assignment = yield* requestAllocation(person, ago);
    let day = ago;
    if (assignment.status === 'PENDING_APPROVAL') {
      day = sooner(day, 0, 2);
      yield* decideAllocation(person, 'approve', null, day);
    }
    day = sooner(day, 0, 3);
    yield day;
    await act(person, 'assignments.acknowledge', (auth, origin) =>
      api.assignments.acknowledge(auth, state.assignmentId, origin),
    );
    state.holder = person;
    return day;
  }

  async function* giveBack(ago, details = {}) {
    yield ago;
    const person = state.holder;
    const input = {
      assignmentId: state.assignmentId,
      returnedOn: clock.today(),
      condition: 'good',
      missingItems: null,
      damageNotes: null,
      remarks: null,
      ...details,
    };
    const returned = await act(managerOtherThan(person), 'returns.manage', (auth, origin) =>
      api.returns.process(auth, input, origin),
    );
    state.holder = undefined;
    return { id: returned.id, person };
  }

  async function* acknowledgeReturn({ id, person }, ago) {
    yield ago;
    await act(person, 'returns.acknowledge', (auth, origin) =>
      api.returns.acknowledge(auth, id, origin),
    );
  }

  async function* inspect({ id, person }, outcome, condition, notes, ago) {
    yield ago;
    await act(managerOtherThan(person), 'returns.manage', (auth, origin) =>
      api.returns.inspect(auth, id, { outcome, condition, notes }, origin),
    );
  }

  async function* requestTransfer(ago) {
    yield ago;
    // Another department, so the receiving manager has something to approve.
    const receiver = random.pick(
      colleagues.filter((person) => person.department !== departmentOf(state.holder)),
    ).index;
    const input = {
      assetId: state.assetId,
      kind: 'employee',
      toEmployeeId: ids.employees.get(receiver),
      transferDate: clock.today(),
      reason: random.pick(['Moved to another team', 'Project handover', 'Better fit for the role']),
    };
    const transfer = await act(managerOtherThan(receiver), 'transfers.manage', (auth, origin) =>
      api.transfers.request(auth, input, origin),
    );
    return { id: transfer.id, receiver, status: transfer.status };
  }

  async function* decideTransfer({ id, receiver }, action, reason, ago) {
    yield ago;
    await act(approverFor(receiver), 'transfers.approve', (auth, origin) =>
      api.transfers[action](auth, id, reason, origin),
    );
  }

  async function* receiveTransfer({ id, receiver }, ago) {
    yield ago;
    await act(receiver, 'assignments.acknowledge', (auth, origin) =>
      api.transfers.acknowledge(auth, id, origin),
    );
    state.holder = receiver;
  }

  async function* move(kind, target, reason, ago) {
    yield ago;
    const input = { assetId: state.assetId, kind, transferDate: clock.today(), reason, ...target };
    await act(managerOtherThan(), 'transfers.manage', (auth, origin) =>
      api.transfers.request(auth, input, origin),
    );
  }

  async function* raiseRepair(ago) {
    yield ago;
    const [issueDescription, resolutionNotes, cost] = random.pick(ISSUES);
    const priority = random.pick(['low', 'medium', 'medium', 'high', 'critical']);
    const input = { assetId: state.assetId, issueDescription, priority };
    const raisedBy = state.holder ?? managerOtherThan();
    const request = await act(raisedBy, 'maintenance.request', (auth, origin) =>
      api.maintenance.raise(auth, input, origin),
    );
    return { id: request.id, resolutionNotes, cost, technician: random.pick(technicians).index };
  }

  async function* assignRepair({ id, technician }, ago) {
    yield ago;
    await act(managerOtherThan(), 'maintenance.manage', (auth, origin) =>
      api.maintenance.assign(auth, id, ids.users.get(technician), origin),
    );
  }

  /** start, pause or resume, by the assigned technician. */
  async function* workOnRepair({ id, technician }, action, ago) {
    yield ago;
    const note = action === 'pause' ? ['Waiting for the part from the supplier'] : [];
    await act(technician, 'maintenance.work', (auth, origin) =>
      api.maintenance[action](auth, id, ...note, origin),
    );
  }

  async function* beginRepair(ago) {
    const repair = yield* raiseRepair(ago);
    const assignedAgo = sooner(ago, 0, 2);
    yield* assignRepair(repair, assignedAgo);
    const startedAgo = sooner(assignedAgo, 0, 3);
    yield* workOnRepair(repair, 'start', startedAgo);
    return { ...repair, startedAgo };
  }

  async function* repairFully(ago) {
    const repair = yield* beginRepair(ago);
    let day = repair.startedAgo;
    if (random.between(1, 2) === 1) {
      day = sooner(day, 1, 2);
      yield* workOnRepair(repair, 'pause', day);
      day = sooner(day, 3, 9);
      yield* workOnRepair(repair, 'resume', day);
    }
    day = sooner(day, 1, 4);
    yield day;
    const input = {
      completionDate: clock.today(),
      resolutionNotes: repair.resolutionNotes,
      repairCost: repair.cost.toFixed(2),
      serviceProvider: random.pick(['In-house IT', 'Example Repairs Ltd', 'Testville Service']),
      condition: 'good',
    };
    await act(repair.technician, 'maintenance.work', (auth, origin) =>
      api.maintenance.complete(auth, repair.id, input, origin),
    );
    return day;
  }

  async function* retire(reason, disposal, ago) {
    yield ago;
    const { updatedAt } = await api.prisma.asset.findUniqueOrThrow({
      where: { id: state.assetId },
      select: { updatedAt: true },
    });
    const input = {
      reason,
      retirementDate: clock.today(),
      notes: null,
      disposalMethod: disposal?.method ?? null,
      disposalDate: disposal === undefined ? null : clock.today(),
      disposalValue: disposal?.value ?? null,
    };
    return act(managerOtherThan(), 'assets.retire', (auth, origin) =>
      api.retirements.retire(auth, state.assetId, input, updatedAt.toISOString(), origin),
    );
  }

  async function* disposeLater(retirement, { method, value }, ago) {
    yield ago;
    const input = { disposalMethod: method, disposalDate: clock.today(), disposalValue: value };
    const readAt = retirement.updatedAt.toISOString();
    await act(managerOtherThan(), 'assets.retire', (auth, origin) =>
      api.retirements.updateDisposal(auth, state.assetId, input, readAt, origin),
    );
  }

  async function* reportLost(reason, ago) {
    yield ago;
    const { updatedAt } = await api.prisma.asset.findUniqueOrThrow({
      where: { id: state.assetId },
      select: { updatedAt: true },
    });
    await act(managerOtherThan(), 'assets.manage', (auth, origin) =>
      api.assets.changeStatus(auth, state.assetId, 'lost', reason, updatedAt.toISOString(), origin),
    );
  }

  return {
    ...{ random, state, sooner, managerOtherThan, register, allocate, requestAllocation },
    ...{ decideAllocation, giveBack, acknowledgeReturn, inspect, requestTransfer, decideTransfer },
    ...{ receiveTransfer, move, raiseRepair, assignRepair, workOnRepair, beginRepair },
    ...{ repairFully, retire, disposeLater, reportLost, colleagues },
  };
}

/** An employee leaves: only possible once nothing is held, which is why it follows a return. */
async function* leaveCompany({ api, act, ids }, person, ago) {
  yield ago;
  const employeeId = ids.employees.get(person);
  const employee = await api.prisma.employee.findUniqueOrThrow({ where: { id: employeeId } });
  await act('admin', 'admin.employees.manage', (auth, origin) =>
    api.employees.setActive(auth, employeeId, false, employee.updatedAt.toISOString(), origin),
  );
  const user = await api.prisma.user.findUniqueOrThrow({ where: { id: employee.userId } });
  const input = { isActive: false, expectedUpdatedAt: user.updatedAt.toISOString() };
  await act('admin', 'admin.users.manage', (auth, origin) =>
    api.setUserStatus.execute(auth, user.id, input, origin),
  );
}

/** One generator per story in plan.mjs. `ready` is the first day the asset can be handed out. */
const TELL = {
  async *held(steps, asset, ready) {
    yield* steps.allocate(asset.holder, ready);
  },
  async *heldAndRepaired(steps, asset, ready) {
    const received = yield* steps.allocate(asset.holder, ready);
    yield* steps.repairFully(steps.random.between(30, Math.floor(received * 0.7)));
  },
  async *reallocated(steps, asset, ready) {
    const received = yield* steps.allocate(asset.holder, ready);
    const returnedAgo = Math.floor(received * (steps.random.between(35, 65) / 100));
    const returned = yield* steps.giveBack(returnedAgo);
    yield* steps.acknowledgeReturn(returned, steps.sooner(returnedAgo, 0, 1));
    const inspectedAgo = steps.sooner(returnedAgo, 1, 4);
    yield* steps.inspect(returned, 'available', 'good', null, inspectedAgo);
    const next = steps.random.pick(steps.colleagues.filter(({ index }) => index !== asset.holder));
    yield* steps.allocate(next.index, steps.sooner(inspectedAgo, 3, 30));
  },
  async *transferred(steps, asset, ready) {
    const received = yield* steps.allocate(asset.holder, ready);
    let day = Math.floor(received * (steps.random.between(20, 70) / 100));
    const transfer = yield* steps.requestTransfer(day);
    if (transfer.status === 'PENDING_APPROVAL') {
      day = steps.sooner(day, 0, 2);
      yield* steps.decideTransfer(transfer, 'approve', null, day);
    }
    yield* steps.receiveTransfer(transfer, steps.sooner(day, 1, 4));
  },
  async *transferAwaitingApproval(steps, asset, ready) {
    yield* steps.allocate(asset.holder, ready);
    yield* steps.requestTransfer(1 + asset.variant);
  },
  async *transferAwaitingReceipt(steps, asset, ready) {
    yield* steps.allocate(asset.holder, ready);
    const transfer = yield* steps.requestTransfer(5 + asset.variant);
    yield* steps.decideTransfer(transfer, 'approve', 'Agreed with both teams', 2);
  },
  async *transferRejected(steps, asset, ready) {
    yield* steps.allocate(asset.holder, ready);
    const transfer = yield* steps.requestTransfer(48);
    yield* steps.decideTransfer(transfer, 'reject', 'The team already has a spare', 46);
  },
  async *transferCancelled(steps, asset, ready, { api, act }) {
    yield* steps.allocate(asset.holder, ready);
    const transfer = yield* steps.requestTransfer(33);
    yield 31;
    await act(steps.managerOtherThan(), 'transfers.manage', (auth, origin) =>
      api.transfers.cancel(auth, transfer.id, 'Requested for the wrong device', origin),
    );
  },
  async *allocationAwaitingApproval(steps, asset) {
    yield* steps.requestAllocation(asset.holder, 1 + asset.variant);
  },
  async *allocationAwaitingReceipt(steps, asset) {
    yield* steps.requestAllocation(asset.holder, 6 + asset.variant);
    yield* steps.decideAllocation(asset.holder, 'approve', null, 3);
  },
  async *allocationRejected(steps, asset, ready) {
    yield* steps.requestAllocation(asset.holder, ready);
    const reason = 'Already has an equivalent device';
    yield* steps.decideAllocation(asset.holder, 'reject', reason, steps.sooner(ready, 1, 3));
  },
  async *allocationCancelled(steps, asset, ready, { api, act }) {
    const assignment = yield* steps.requestAllocation(asset.holder, ready);
    yield steps.sooner(ready, 1, 3);
    await act(steps.managerOtherThan(), 'assignments.manage', (auth, origin) =>
      api.assignments.cancel(auth, assignment.id, 'Employee chose another model', origin),
    );
  },
  async *returned(steps, asset, ready, context) {
    const received = yield* steps.allocate(asset.holder, ready);
    const returnedAgo = steps.random.between(15, Math.floor(received * 0.6));
    const returned = yield* steps.giveBack(returnedAgo);
    const acknowledgedAgo = steps.sooner(returnedAgo, 0, 1);
    yield* steps.acknowledgeReturn(returned, acknowledgedAgo);
    const inspectedAgo = steps.sooner(acknowledgedAgo, 1, 3);
    yield* steps.inspect(returned, 'available', 'good', 'Wiped and reset', inspectedAgo);
    if (context.plan.employees[asset.holder].isLeaver) {
      yield* leaveCompany(context, asset.holder, steps.sooner(inspectedAgo, 1, 3));
    }
  },
  async *returnAwaitingInspection(steps, asset, ready) {
    yield* steps.allocate(asset.holder, ready);
    const isDamaged = asset.variant === 0;
    const details = isDamaged
      ? { condition: 'damaged', damageNotes: 'Cracked corner', missingItems: 'Charger' }
      : { condition: 'fair' };
    yield* steps.giveBack(1 + asset.variant, details);
  },
  async *repairInProgress(steps, asset, ready) {
    yield* steps.allocate(asset.holder, ready);
    yield* steps.beginRepair(7 + asset.variant);
  },
  async *repairAwaitingParts(steps, asset, ready) {
    yield* steps.allocate(asset.holder, ready);
    const repair = yield* steps.beginRepair(14 + asset.variant);
    yield* steps.workOnRepair(repair, 'pause', steps.sooner(repair.startedAgo, 1, 3));
  },
  async *repairRequested(steps, asset, ready) {
    yield* steps.allocate(asset.holder, ready);
    yield* steps.raiseRepair(1 + asset.variant);
  },
  async *repairAssigned(steps, asset, ready) {
    yield* steps.allocate(asset.holder, ready);
    const repair = yield* steps.raiseRepair(4);
    yield* steps.assignRepair(repair, 3);
  },
  async *repairAfterReturn(steps, asset, ready) {
    yield* steps.allocate(asset.holder, ready);
    const details = { condition: 'damaged', damageNotes: 'Keyboard damaged by a spill' };
    const returned = yield* steps.giveBack(20 + asset.variant, details);
    yield* steps.inspect(returned, 'maintenance', 'damaged', 'Needs repair before reuse', 17);
    yield* steps.beginRepair(15);
  },
  async *lostAfterReturn(steps, asset, ready) {
    const received = yield* steps.allocate(asset.holder, ready);
    const returnedAgo = Math.floor(received * 0.3);
    const returned = yield* steps.giveBack(returnedAgo);
    const notes = 'Missing from the storage room at the stock check';
    yield* steps.inspect(returned, 'lost', 'good', notes, steps.sooner(returnedAgo, 5, 9));
  },
  async *retired(steps, asset, ready) {
    const received = yield* steps.allocate(asset.holder, ready);
    const returnedAgo = Math.floor(received * (steps.random.between(10, 30) / 100));
    const returned = yield* steps.giveBack(returnedAgo, { condition: 'fair' });
    if (asset.variant === 0) {
      // Retired straight from inspection, which closes the waiting return.
      const disposal = { method: 'sold', value: '85.00' };
      yield* steps.retire('Too old to reissue', disposal, steps.sooner(returnedAgo, 1, 4));
      return;
    }
    const inspectedAgo = steps.sooner(returnedAgo, 1, 4);
    yield* steps.inspect(returned, 'available', 'fair', 'Worn but working', inspectedAgo);
    const retiredAgo = steps.sooner(inspectedAgo, 5, 20);
    const immediate = asset.variant === 1 ? { method: 'recycled', value: null } : undefined;
    const retirement = yield* steps.retire('End of useful life', immediate, retiredAgo);
    if (asset.variant === 2) {
      const disposal = { method: 'donated', value: '0.00' };
      yield* steps.disposeLater(retirement, disposal, steps.sooner(retiredAgo, 10, 30));
    }
  },
  async *inService() {
    // Registered and in use as shared equipment; its contracts and reminders are its history.
  },
  async *movedLocation(steps, asset, ready, { ids }) {
    const target = asset.location === 'NORTH' ? 'SOUTH' : 'NORTH';
    const reason = 'Branch network upgrade';
    const day = steps.random.between(5, Math.floor(ready * 0.8));
    yield* steps.move('location', { toLocationId: ids.locations.get(target) }, reason, day);
  },
  async *movedDepartment(steps, asset, ready, { ids }) {
    const target = steps.random.pick(['ENG', 'OPS', 'CS']);
    const reason = 'Department takes over the equipment';
    const day = steps.random.between(5, Math.floor(ready * 0.8));
    yield* steps.move('department', { toDepartmentId: ids.departments.get(target) }, reason, day);
  },
  async *sharedAndRepaired(steps, asset, ready) {
    yield* steps.repairFully(steps.random.between(30, Math.floor(ready * 0.8)));
  },
  async *repairCancelled(steps, asset, ready, { api, act }) {
    const repair = yield* steps.raiseRepair(Math.floor(ready * 0.4));
    yield steps.sooner(Math.floor(ready * 0.4), 1, 2);
    await act(steps.managerOtherThan(), 'maintenance.manage', (auth, origin) =>
      api.maintenance.cancel(auth, repair.id, 'Fixed itself after a restart', origin),
    );
  },
  async *reportedLost(steps, asset, ready) {
    yield* steps.reportLost('Not found during the yearly stock check', Math.floor(ready * 0.2));
  },
  async *retiredShared(steps, asset, ready) {
    const day = steps.random.between(40, 160);
    if (asset.variant === 0) {
      // Retired in the middle of a repair, which cancels the request.
      const repair = yield* steps.beginRepair(Math.min(ready, day + 12));
      const disposal = { method: 'scrapped', value: null };
      yield* steps.retire('Repair costs more than it is worth', disposal, repair.startedAgo - 3);
      return;
    }
    const retirement = yield* steps.retire('Replaced by a newer model', undefined, day);
    if (asset.variant === 1) {
      const disposal = { method: 'returned_to_vendor', value: '150.00' };
      yield* steps.disposeLater(retirement, disposal, steps.sooner(day, 10, 30));
    }
  },
};

/** Yearly service contracts. One in five was not renewed the last time. */
async function* renewContracts({ api, act, plan, ids }, asset, steps) {
  const { random } = steps;
  const vendor = random.pick(['Example Service Partners', 'Testville Maintenance Co']);
  const cost = (random.between(12, 60) * 10).toFixed(2);
  let startAgo = asset.registeredAgo - random.between(5, 20);
  for (let year = 1; startAgo >= 1; year += 1) {
    const isLast = startAgo - CONTRACT_DAYS < 1;
    if (isLast && year > 1 && asset.index % 5 === 0) return;
    yield startAgo;
    const input = {
      vendor,
      contractReference: `AMC-${String(1000 + asset.index)}-${String(year)}`,
      startDate: daysBefore(plan.today, startAgo),
      endDate: daysBefore(plan.today, startAgo - CONTRACT_DAYS + 1),
      cost,
      notes: null,
    };
    await act(steps.managerOtherThan(), 'warranty.manage', (auth, origin) =>
      api.contracts.create(auth, ids.assets.get(asset.index), input, origin),
    );
    startAgo -= CONTRACT_DAYS;
  }
}

async function* tellStory(context, asset) {
  const steps = createSteps(context, asset);
  const ready = yield* steps.register();
  yield* TELL[asset.story](steps, asset, ready, context);
}

/** Plays everything. `seedBase` adds the roles, categories and the first Super Admin. */
export async function playTimeline({ api, plan, password, adminEmail, seedBase }) {
  const goLive = Date.parse(`${daysBefore(plan.today, GO_LIVE_AGO)}T06:00:00Z`);
  const clock = createClock(goLive);
  try {
    await seedBase();
    const { act, link } = createActors(api, adminEmail);
    const ids = {
      ...{ categories: new Map(), locations: new Map(), departments: new Map() },
      ...{ users: new Map(), employees: new Map(), managers: new Map(), assets: new Map() },
    };
    const context = { api, act, link, plan, password, ids, clock };
    await setUpOrganization(context);
    await runInOrder(
      [
        switchApprovalOn(context),
        sendReminders(context),
        ...plan.assets.map((asset) => tellStory(context, asset)),
        ...plan.assets
          .filter((asset) => asset.hasContract)
          .map((asset) => renewContracts(context, asset, createSteps(context, asset))),
      ],
      clock,
      plan.today,
    );
    return ids;
  } finally {
    clock.restore();
  }
}
