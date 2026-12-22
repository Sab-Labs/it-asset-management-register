// Run with: node --test scripts/sample-data/sample-data.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertDisposableContainer,
  assertLocalDocker,
  assertMarked,
  assertNotProduction,
  CONTAINER,
  readSamplePassword,
} from './environment.mjs';
import { ASSET_COUNT, buildPlan, EMPLOYEE_COUNT, expectedStatusCounts } from './plan.mjs';

const container = (changes = {}) => ({
  Name: `/${CONTAINER.name}`,
  Config: {
    Labels: { [CONTAINER.labelKey]: CONTAINER.labelValue },
    Image: CONTAINER.image,
  },
  HostConfig: {
    PortBindings: { '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: String(CONTAINER.port) }] },
  },
  ...changes,
});

test('accepts only the container this tool created', () => {
  assert.doesNotThrow(() => assertDisposableContainer(container()));
});

test('refuses a container without the disposable label, whatever its name', () => {
  for (const Labels of [{}, null, { [CONTAINER.labelKey]: 'something-else' }]) {
    const other = container({ Config: { Labels, Image: CONTAINER.image } });
    assert.throws(() => assertDisposableContainer(other), /not created by the sample-data tool/);
  }
});

test('refuses a container with another name or image', () => {
  assert.throws(() => assertDisposableContainer(container({ Name: '/itam-db-1' })), /name/);
  const other = container();
  other.Config.Image = 'postgres:latest';
  assert.throws(() => assertDisposableContainer(other), /image/);
});

test('refuses a database reachable from the network or on another port', () => {
  const port = String(CONTAINER.port);
  const bindings = [
    undefined,
    [],
    [{ HostIp: '0.0.0.0', HostPort: port }],
    [{ HostIp: '', HostPort: port }],
    [{ HostIp: '127.0.0.1', HostPort: '5432' }],
    [
      { HostIp: '127.0.0.1', HostPort: port },
      { HostIp: '::', HostPort: port },
    ],
  ];
  for (const binding of bindings) {
    const exposed = container({ HostConfig: { PortBindings: { '5432/tcp': binding } } });
    assert.throws(() => assertDisposableContainer(exposed), /loopback/);
  }
});

test('refuses a database without the marker of this container', async () => {
  const answer = (name, marker) => () => Promise.resolve([{ name, marker }]);
  const good = `${CONTAINER.labelValue}:abc`;
  await assert.doesNotReject(assertMarked(answer(CONTAINER.database, good), 'abc'));
  for (const run of [
    answer(CONTAINER.database, null),
    answer(CONTAINER.database, `${CONTAINER.labelValue}:other`),
    answer('it_asset_management', good),
    answer('it_asset_management_test', null),
    () => Promise.resolve([]),
  ]) {
    await assert.rejects(assertMarked(run, 'abc'), /not the sample database/);
  }
});

test('refuses a remote Docker engine', () => {
  for (const host of ['npipe:////./pipe/dockerDesktopLinuxEngine', 'unix:///var/run/docker.sock']) {
    assert.doesNotThrow(() => assertLocalDocker(host));
  }
  for (const host of [
    'tcp://10.0.0.5:2376',
    'ssh://ops@db-host',
    'npipe:////other-pc/pipe/x',
    '',
  ]) {
    assert.throws(() => assertLocalDocker(host), /this computer/);
  }
});

test('refuses to run where NODE_ENV is production', () => {
  assert.throws(() => assertNotProduction({ NODE_ENV: 'production' }), /production/);
  assert.throws(() => assertNotProduction({ NODE_ENV: ' Production ' }), /production/);
  assert.doesNotThrow(() => assertNotProduction({}));
});

test('needs a sign-in password, and never repeats it in an error', () => {
  assert.throws(() => readSamplePassword({}), /SAMPLE_DATA_PASSWORD/);
  const short = 'abc-123-xyz';
  assert.throws(
    () => readSamplePassword({ SAMPLE_DATA_PASSWORD: short }),
    (error) => /12 to 128/.test(error.message) && !error.message.includes(short),
  );
  assert.throws(() => readSamplePassword({ SAMPLE_DATA_PASSWORD: 'x'.repeat(129) }), /12 to 128/);
  assert.equal(readSamplePassword({ SAMPLE_DATA_PASSWORD: 'x'.repeat(12) }), 'x'.repeat(12));
});

const TODAY = '2026-12-16';

test('plans exactly 150 assets and 50 employees', () => {
  const plan = buildPlan(TODAY);
  assert.equal(ASSET_COUNT, 150);
  assert.equal(EMPLOYEE_COUNT, 50);
  assert.equal(plan.assets.length, 150);
  assert.equal(plan.employees.length, 50);
});

test('plans the same data every time for the same day', () => {
  assert.deepEqual(buildPlan(TODAY), buildPlan(TODAY));
});

test('codes, names, emails and serial numbers are unique, and emails are synthetic', () => {
  const { employees, assets } = buildPlan(TODAY);
  const assertUnique = (values) => assert.equal(new Set(values).size, values.length);
  assertUnique(employees.map((employee) => employee.code));
  assertUnique(employees.map((employee) => employee.fullName));
  assertUnique(employees.map((employee) => employee.email));
  assertUnique(assets.map((asset) => asset.input.serialNumber.toUpperCase()));
  assert.ok(employees.every((employee) => employee.email.endsWith('@example.test')));
});

test('covers every staff role, and every department has exactly one manager', () => {
  const { employees, departments } = buildPlan(TODAY);
  assert.deepEqual([...new Set(employees.map((employee) => employee.role))].sort(), [
    'asset_manager',
    'department_manager',
    'employee',
    'it_support',
  ]);
  for (const department of departments) {
    const managers = employees.filter(
      (employee) =>
        employee.department === department.code && employee.role === 'department_manager',
    );
    assert.equal(managers.length, 1, department.code);
  }
});

test('covers every asset status, and the expected counts add up', () => {
  const counts = expectedStatusCounts(buildPlan(TODAY));
  assert.deepEqual(Object.keys(counts).sort(), [
    'ASSIGNED',
    'AVAILABLE',
    'LOST',
    'MAINTENANCE',
    'PENDING_INSPECTION',
    'RESERVED',
    'RETIRED',
  ]);
  assert.equal(
    Object.values(counts).reduce((sum, count) => sum + count, 0),
    150,
  );
});

test('dates are in order and never in the future, on any day of the year', () => {
  for (const today of ['2026-12-16', '2028-02-29', '2027-01-01', '2027-03-31']) {
    for (const { input, registeredAgo } of buildPlan(today).assets) {
      assert.ok(registeredAgo > 0);
      assert.ok(input.purchaseDate < today, input.name);
      assert.ok(input.warrantyEndDate > input.warrantyStartDate, input.name);
      assert.ok(Number(input.purchaseCost) > 0);
    }
  }
});

test('at least ten warranties end inside the 90-day reminder window', () => {
  const ending = buildPlan(TODAY).assets.filter(
    ({ input }) => input.warrantyEndDate >= TODAY && input.warrantyEndDate <= '2027-03-16',
  );
  assert.ok(ending.length >= 10, String(ending.length));
});
