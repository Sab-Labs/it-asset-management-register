// What the sample organization looks like. Pure and deterministic: the same day gives the same
// plan. Every person, email, serial number and invoice is invented.

export const ASSET_COUNT = 150;
export const EMPLOYEE_COUNT = 50;

/** Days before today. The register went live here; older purchases were registered soon after. */
export const GO_LIVE_AGO = 1000;
/** Allocations needed no approval before this day, and a department manager's after it. */
export const APPROVAL_ENABLED_AGO = 365;

const DAY_MS = 24 * 60 * 60 * 1000;
const RANDOM_SEED = 20_261_216;

export function daysBefore(today, ago) {
  return new Date(Date.parse(`${today}T00:00:00Z`) - ago * DAY_MS).toISOString().slice(0, 10);
}

/** mulberry32: small, seeded, and good enough to make sample data look varied. */
export function createRandom(seed) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
  const between = (low, high) => low + Math.floor(next() * (high - low + 1));
  const pick = (items) => items[between(0, items.length - 1)];
  const shuffle = (items) => {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index -= 1) {
      const other = between(0, index);
      [result[index], result[other]] = [result[other], result[index]];
    }
    return result;
  };
  return { between, pick, shuffle };
}

const DEPARTMENTS = [
  { code: 'IT', name: 'Information Technology', size: 9 },
  { code: 'ENG', name: 'Engineering', size: 11 },
  { code: 'FIN', name: 'Finance', size: 5 },
  { code: 'HR', name: 'Human Resources', size: 4 },
  { code: 'SAL', name: 'Sales', size: 7 },
  { code: 'MKT', name: 'Marketing', size: 4 },
  { code: 'OPS', name: 'Operations', size: 6 },
  { code: 'CS', name: 'Customer Support', size: 4 },
];

const LOCATIONS = [
  { code: 'HQ', name: 'Head Office', address: '1 Sample Street, Testville' },
  { code: 'NORTH', name: 'North Branch', address: '22 Example Road, Northtown' },
  { code: 'SOUTH', name: 'South Branch', address: '8 Placeholder Avenue, Southport' },
  { code: 'DC1', name: 'Data Centre', address: 'Unit 4, Fictional Park, Testville' },
];
/** Head Office is listed twice because about half the staff sit there. */
const OFFICES = ['HQ', 'HQ', 'NORTH', 'SOUTH'];

const FIRST_NAMES = (
  'Aarav Beatriz Callum Divya Elena Farid Grace Hiro Imani Jonas Kavya Leon Maya Nikhil Olivia ' +
  'Pedro Qadira Rohan Sofia Tomas Uma Viktor Wendy Xavier Yara Zane Amara Bruno Chloe Dmitri ' +
  'Esha Felix Gita Hugo Isla Jamal Keiko Luca Meera Noah Oscar Priya Rafael Selma Tariq Ursula ' +
  'Vihaan Willa Yusuf Zoe'
).split(' ');
const LAST_NAMES = (
  'Adler Bose Castillo Dutta Eriksen Fernandes Gallo Hassan Iyer Jensen Kapoor Lindqvist Mehta ' +
  'Novak Okafor Pereira Quinn Reddy Santos Tanaka Underwood Varga Walsh Yilmaz Zeller'
).split(' ');

const JOB_TITLES = {
  IT: ['Systems Analyst', 'Network Engineer', 'Database Administrator'],
  ENG: ['Software Engineer', 'Senior Software Engineer', 'QA Engineer', 'Product Designer'],
  FIN: ['Accountant', 'Financial Analyst'],
  HR: ['HR Partner', 'Recruiter'],
  SAL: ['Account Executive', 'Sales Associate'],
  MKT: ['Content Specialist', 'Campaign Manager'],
  OPS: ['Operations Coordinator', 'Logistics Specialist'],
  CS: ['Support Specialist', 'Support Team Lead'],
};

/** The last two employees leave the company once their assets are back. */
const LEAVER_COUNT = 2;

/** The first person of a department manages it; IT also has two asset managers and three support. */
function jobFor(random, department, position) {
  if (position === 0) return { role: 'department_manager', title: `Head of ${department.name}` };
  if (department.code === 'IT' && position <= 2) {
    return { role: 'asset_manager', title: 'IT Asset Manager' };
  }
  if (department.code === 'IT' && position <= 5) {
    return { role: 'it_support', title: 'IT Support Engineer' };
  }
  return { role: 'employee', title: random.pick(JOB_TITLES[department.code]) };
}

function buildEmployees(random) {
  const jobs = DEPARTMENTS.flatMap((department) =>
    Array.from({ length: department.size }, (_, position) => ({
      department: department.code,
      ...jobFor(random, department, position),
    })),
  );
  return jobs.map(({ department, role, title }, index) => {
    const firstName = FIRST_NAMES[index];
    const lastName = LAST_NAMES[(index * 7) % LAST_NAMES.length];
    return {
      index,
      code: `EMP-${String(index + 1).padStart(4, '0')}`,
      fullName: `${firstName} ${lastName}`,
      email: `${firstName}.${lastName}@example.test`.toLowerCase(),
      contactNumber: `+1 555 01${String(index).padStart(2, '0')}`,
      designation: title,
      department,
      location: random.pick(OFFICES),
      role,
      isLeaver: index >= jobs.length - LEAVER_COUNT,
    };
  });
}

const personal = (count, usefulLifeYears, residualPercent, models) => ({
  use: 'personal',
  count,
  usefulLifeYears,
  residualPercent,
  models,
});
const shared = (...details) => ({ ...personal(...details), use: 'shared' });

/** Per category: how many, useful life in years, residual %, and [manufacturer, model, price]. */
const CATALOGUE = {
  LAPTOP: personal(45, 4, '10', [
    ['Northwind', 'ProBook 14', 1249],
    ['Northwind', 'ProBook 16', 1689],
    ['Contoso', 'AirLite 13', 1099],
    ['Fabrikam', 'WorkStation M5', 2349],
  ]),
  MONITOR: personal(28, 6, '5', [
    ['Contoso', 'ViewMax 27', 329],
    ['Fabrikam', 'UltraWide 34', 649],
    ['Northwind', 'Display 24', 189],
  ]),
  DESKTOP: personal(10, 5, '8', [
    ['Contoso', 'Tower 700', 999],
    ['Northwind', 'MiniDesk G3', 749],
  ]),
  MOBILE_PHONE: personal(16, 3, '15', [
    ['Litware', 'Phone 12', 699],
    ['Litware', 'Phone 12 Pro', 999],
    ['Adatum', 'Mobile X', 549],
  ]),
  TABLET: personal(8, 4, '10', [
    ['Litware', 'Tab 11', 479],
    ['Adatum', 'Slate 10', 399],
  ]),
  ACCESSORIES: personal(10, 3, '0', [
    ['Contoso', 'USB-C Dock', 219],
    ['Fabrikam', 'Headset 700', 159],
  ]),
  PRINTER: shared(6, 5, '5', [
    ['Proseware', 'LaserJet M400', 899],
    ['Proseware', 'ColorPrint C750', 2199],
  ]),
  SERVER: shared(5, 5, '10', [
    ['Fabrikam', 'RackServer R650', 8499],
    ['Contoso', 'EdgeServer T40', 4299],
  ]),
  NETWORK_SWITCH: shared(5, 7, '5', [
    ['Tailspin', 'Switch 48P', 1899],
    ['Tailspin', 'Switch 24P', 1099],
  ]),
  ROUTER: shared(3, 6, '5', [['Tailspin', 'Router AX200', 1349]]),
  FIREWALL: shared(2, 5, '5', [['Wingtip', 'Guard 600', 3799]]),
  STORAGE_DEVICE: shared(4, 5, '5', [
    ['Adatum', 'NAS 8-Bay', 2899],
    ['Adatum', 'SAN Shelf', 6999],
  ]),
  UPS: shared(4, 6, '5', [['Wingtip', 'PowerSafe 3000', 1249]]),
  OTHER: shared(4, 5, '10', [['Contoso', 'Meeting Room Camera', 1150]]),
};

/** Service contracts make sense only for equipment a vendor looks after on site. */
const CONTRACT_CATEGORIES = new Set([
  'PRINTER',
  'SERVER',
  'NETWORK_SWITCH',
  'ROUTER',
  'FIREWALL',
  'STORAGE_DEVICE',
  'UPS',
]);

/**
 * One life an asset can have: how many assets live it, the status it ends in, and how many days
 * ago such an asset was bought at the latest and at the earliest. timeline.mjs plays the stories.
 */
const STORIES = {
  personal: {
    held: [50, 'ASSIGNED', 45, 1080],
    heldAndRepaired: [8, 'ASSIGNED', 300, 1080],
    reallocated: [10, 'ASSIGNED', 420, 1080],
    transferred: [8, 'ASSIGNED', 300, 1080],
    transferAwaitingApproval: [3, 'ASSIGNED', 150, 900],
    transferAwaitingReceipt: [2, 'ASSIGNED', 150, 900],
    transferRejected: [1, 'ASSIGNED', 200, 900],
    transferCancelled: [1, 'ASSIGNED', 200, 900],
    allocationAwaitingApproval: [3, 'RESERVED', 20, 60],
    allocationAwaitingReceipt: [3, 'RESERVED', 20, 60],
    allocationRejected: [2, 'AVAILABLE', 60, 300],
    allocationCancelled: [2, 'AVAILABLE', 60, 300],
    returned: [6, 'AVAILABLE', 420, 1080],
    returnAwaitingInspection: [4, 'PENDING_INSPECTION', 300, 1080],
    repairInProgress: [2, 'MAINTENANCE', 250, 1000],
    repairAwaitingParts: [2, 'MAINTENANCE', 250, 1000],
    repairRequested: [2, 'ASSIGNED', 250, 1000],
    repairAssigned: [1, 'ASSIGNED', 250, 1000],
    repairAfterReturn: [2, 'MAINTENANCE', 420, 1080],
    lostAfterReturn: [1, 'LOST', 420, 1000],
    retired: [4, 'RETIRED', 800, 1080],
  },
  shared: {
    inService: [18, 'AVAILABLE', 90, 1080],
    movedLocation: [4, 'AVAILABLE', 250, 1000],
    movedDepartment: [3, 'AVAILABLE', 250, 1000],
    sharedAndRepaired: [3, 'AVAILABLE', 420, 1080],
    repairCancelled: [1, 'AVAILABLE', 250, 900],
    reportedLost: [1, 'LOST', 420, 1000],
    retiredShared: [3, 'RETIRED', 800, 1080],
  },
};

const DAYS_PER_YEAR = 365;
/** Warranties ending this many days from now, so reminders and "expiring soon" have content. */
const WARRANTY_ENDS_IN = [4, 11, 19, 27, 38, 47, 58, 69, 81, 88];
/** Leaves a manager's asset time to be allocated and received before approval was switched on. */
const MANAGER_PURCHASE_AGO = [APPROVAL_ENABLED_AGO + 135, 1080];

/** Hands people out in turn, so everybody has one laptop before anybody has a second. */
function createRota(random, people) {
  const turns = new Map();
  return (category) => {
    const turn = turns.get(category) ?? { order: random.shuffle(people), next: 0 };
    turns.set(category, turn);
    const person = turn.order[turn.next % turn.order.length];
    turn.next += 1;
    return person;
  };
}

/** One category and one story for each asset. */
function buildSlots(random) {
  return Object.entries(STORIES).flatMap(([use, stories]) => {
    const order = random.shuffle(
      Object.entries(stories).flatMap(([story, [count]]) => Array(count).fill(story)),
    );
    const categories = Object.entries(CATALOGUE).flatMap(([code, entry]) =>
      entry.use === use ? Array(entry.count).fill(code) : [],
    );
    return categories.map((category, index) => ({ use, category, story: order[index] }));
  });
}

function buildAssets(random, today, employees) {
  const isManager = (person) => person.role === 'department_manager';
  const leavers = employees.filter((person) => person.isLeaver);
  const waitingManagers = employees.filter(isManager);
  const nextHolder = createRota(
    random,
    employees.filter((person) => !person.isLeaver && !isManager(person)),
  );
  const told = {};
  const warrantyEndsIn = [...WARRANTY_ENDS_IN];

  return buildSlots(random).map(({ use, category, story }, index) => {
    const variant = told[story] ?? 0;
    told[story] = variant + 1;
    const [, expectedStatus, latest, earliest] = STORIES[use][story];
    const [manufacturer, model, price] = random.pick(CATALOGUE[category].models);
    const warrantyDays = random.pick([1, 2, 3]) * DAYS_PER_YEAR;

    let holder;
    let purchasedAgo = random.between(latest, earliest);
    if (story === 'held' && waitingManagers.length > 0) {
      // Nobody else in a department can approve its manager, so theirs predate the approval rule.
      holder = waitingManagers.shift();
      purchasedAgo = random.between(...MANAGER_PURCHASE_AGO);
    } else {
      if (story === 'returned' && variant < leavers.length) holder = leavers[variant];
      else if (use === 'personal') holder = nextHolder(category);
      const isQuietStory = story === 'held' || story === 'inService';
      if (isQuietStory && index % 3 === 0 && warrantyEndsIn.length > 0) {
        purchasedAgo = warrantyDays - warrantyEndsIn.shift();
      }
    }

    const serialNumber = [
      manufacturer.slice(0, 3).toUpperCase(),
      category.slice(0, 3),
      String(100_000 + index * 137),
    ].join('-');
    return {
      index,
      category,
      story,
      variant,
      expectedStatus,
      holder: holder?.index,
      hasContract: CONTRACT_CATEGORIES.has(category) && story !== 'retiredShared',
      registeredAgo: Math.min(purchasedAgo - random.between(2, 8), GO_LIVE_AGO - 10),
      department: holder?.department ?? 'IT',
      location: holder?.location ?? (category === 'PRINTER' ? random.pick(OFFICES) : 'DC1'),
      input: {
        name: `${manufacturer} ${model}`,
        manufacturer,
        model,
        serialNumber,
        description: null,
        purchaseDate: daysBefore(today, purchasedAgo),
        purchaseCost: (price + random.between(-4, 4) * 5).toFixed(2),
        vendor: random.pick(['Sample Supplies Ltd', 'Example IT Wholesale', 'Testville Computers']),
        invoiceNumber: `INV-${String(40_000 + index * 13)}`,
        warrantyStartDate: daysBefore(today, purchasedAgo),
        warrantyEndDate: daysBefore(today, purchasedAgo - warrantyDays),
        warrantyProvider: manufacturer,
        warrantyReference: `WTY-${serialNumber}`,
        amcDetails: null,
        condition: 'new',
        remarks: null,
        customValues: {},
      },
    };
  });
}

export function buildPlan(today) {
  const random = createRandom(RANDOM_SEED);
  const employees = buildEmployees(random);
  return {
    today,
    departments: DEPARTMENTS.map(({ code, name }) => ({ code, name })),
    locations: LOCATIONS,
    categories: Object.entries(CATALOGUE).map(([code, entry]) => ({
      code,
      usefulLifeYears: entry.usefulLifeYears,
      residualPercent: entry.residualPercent,
    })),
    employees,
    assets: buildAssets(random, today, employees),
  };
}

export function expectedStatusCounts(plan) {
  const counts = {};
  for (const { expectedStatus } of plan.assets) {
    counts[expectedStatus] = (counts[expectedStatus] ?? 0) + 1;
  }
  return counts;
}
