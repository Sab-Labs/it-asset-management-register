import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  MaintenanceRequest,
  Asset,
  AssetCategory,
  AssetDepreciation,
  AssetDocument,
  AssetHistoryEntry,
  AssetLifecycle,
  AssetRetirement,
  AssetWarranty,
  Department,
  Employee,
  Location,
  OrganizationSettings,
  Transfer,
} from '@/lib/api-types';
import { apiError } from '@/testing/fetch-mock';
import {
  mockApi,
  pageExit,
  pageOf,
  params,
  renderPage,
  reply,
  userWith,
} from '@/testing/page-harness';
import AssetPage from './page';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);
vi.mock('next/headers', async () => (await import('@/testing/page-harness')).headers);
vi.mock('next/link', async () => (await import('@/testing/page-harness')).link);

afterEach(() => {
  cleanup();
});

const ID = '00000000-0000-4000-8000-00000000a501';
const CATEGORY_ID = '00000000-0000-4000-8000-00000000c501';
const HOLDER_ID = '00000000-0000-4000-8000-00000000e502';
const ASSIGNMENT_ID = '00000000-0000-4000-8000-00000000b501';
const SELF_ID = '00000000-0000-4000-8000-0000000000e1';

const asset: Asset = {
  id: ID,
  assetTag: 'AST-LAPTOP-000001',
  name: 'Test laptop',
  category: { id: CATEGORY_ID, code: 'LAPTOP', name: 'Laptop' },
  manufacturer: 'Example Make',
  model: null,
  serialNumber: 'SN-TEST-1',
  description: null,
  purchaseDate: '2026-01-15',
  purchaseCost: '1200.00',
  vendor: null,
  invoiceNumber: null,
  warrantyStartDate: null,
  warrantyEndDate: null,
  warrantyProvider: null,
  warrantyReference: null,
  amcDetails: null,
  usefulLifeYears: null,
  residualValue: null,
  location: { id: '00000000-0000-4000-8000-00000000f501', name: 'Head office' },
  department: { id: '00000000-0000-4000-8000-00000000d501', name: 'Finance' },
  condition: 'good',
  status: 'available',
  remarks: null,
  customValues: { ram: 16, touchscreen: true, docked: false },
  currentAssignment: null,
  photoDocumentId: null,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-02T10:00:00.000Z',
};

const category: AssetCategory = {
  id: CATEGORY_ID,
  code: 'LAPTOP',
  name: 'Laptop',
  description: null,
  customFieldDefinitions: [],
  defaultUsefulLifeYears: null,
  defaultResidualPercent: null,
  isSystem: false,
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const settings: OrganizationSettings = {
  name: 'Example Org',
  currency: 'EUR',
  timeZone: 'UTC',
  assetTagPrefix: 'AST',
  allocationApprovalEnabled: false,
  warrantyReminderDays: [30],
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const history: AssetHistoryEntry[] = [
  {
    fromStatus: null,
    toStatus: 'available',
    reason: null,
    actorEmail: 'manager@example.test',
    createdAt: '2026-12-01T10:00:00.000Z',
  },
  {
    fromStatus: 'available',
    toStatus: 'lost',
    reason: 'Left on a train',
    actorEmail: null,
    createdAt: '2026-12-02T10:00:00.000Z',
  },
];

const document: AssetDocument = {
  id: '00000000-0000-4000-8000-00000000f601',
  kind: 'invoice',
  name: 'invoice.pdf',
  contentType: 'application/pdf',
  sizeBytes: 2048,
  scanStatus: 'clean',
  uploadedBy: 'manager@example.test',
  uploadedAt: '2026-12-01T11:00:00.000Z',
};

const transfer: Transfer = {
  id: '00000000-0000-4000-8000-00000000f701',
  kind: 'location',
  status: 'completed',
  asset: { id: ID, assetTag: asset.assetTag, name: asset.name },
  fromEmployee: null,
  toEmployee: null,
  fromDepartment: null,
  toDepartment: null,
  fromLocation: null,
  toLocation: { id: '00000000-0000-4000-8000-00000000f502', code: 'BR', name: 'Branch office' },
  fromAssignmentId: null,
  toAssignmentId: null,
  transferDate: '2026-12-03',
  reason: 'Moved desks',
  requestedBy: 'manager@example.test',
  requestedAt: '2026-12-03T10:00:00.000Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  acknowledgedAt: null,
  cancelledBy: null,
  cancelledAt: null,
  cancelReason: null,
  completedAt: '2026-12-03T10:00:00.000Z',
  updatedAt: '2026-12-03T10:00:00.000Z',
};

const colleague: Employee = {
  id: '00000000-0000-4000-8000-00000000e503',
  employeeCode: 'E-COL',
  fullName: 'Colleague Person',
  email: 'colleague@example.test',
  contactNumber: null,
  designation: null,
  department: null,
  location: null,
  reportingManager: null,
  userId: null,
  userEmail: null,
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const department = (id: string, code: string, name: string): Department => ({
  id,
  code,
  name,
  description: null,
  managerEmployeeId: null,
  managerName: null,
  activeEmployeeCount: 0,
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
});

const location = (id: string, code: string, name: string): Location => ({
  id,
  code,
  name,
  address: null,
  activeEmployeeCount: 0,
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
});

// The asset's own department and location, and one other of each.
const departments = [
  department('00000000-0000-4000-8000-00000000d501', 'FIN', 'Finance'),
  department('00000000-0000-4000-8000-00000000d502', 'OPS', 'Operations'),
];
const locations = [
  location('00000000-0000-4000-8000-00000000f501', 'HQ', 'Head office'),
  location('00000000-0000-4000-8000-00000000f502', 'BR', 'Branch office'),
];

const EVERYTHING = [
  'assets.read',
  'assets.manage',
  'assignments.manage',
  'transfers.read',
  'transfers.manage',
];

function routes(
  overrides: Readonly<Record<string, unknown>> = {},
  permissions: readonly string[] = EVERYTHING,
): Record<string, unknown> {
  return {
    '/auth/me': userWith(permissions),
    [`/assets/${ID}`]: asset,
    [`/assets/${ID}/history`]: history,
    [`/assets/${ID}/documents`]: [document],
    '/settings': settings,
    '/transfers': pageOf([transfer]),
    [`/asset-categories/${CATEGORY_ID}`]: category,
    '/employees': pageOf([colleague]),
    '/departments': pageOf(departments),
    '/locations': pageOf(locations),
    ...overrides,
  };
}

const warranty: AssetWarranty = {
  warranty: {
    provider: 'Synthetic Warranty Ltd',
    reference: 'W-1',
    startDate: '2026-01-01',
    endDate: '2027-01-01',
    expiry: { state: 'active', daysLeft: 18, reminderDay: null },
  },
  contracts: [
    {
      id: '00000000-0000-4000-8000-00000000c801',
      assetId: ID,
      vendor: 'Synthetic AMC Co',
      contractReference: 'AMC-1',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      cost: '300.00',
      notes: null,
      createdBy: 'manager@example.test',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      expiry: { state: 'expiring', daysLeft: 17, reminderDay: 30 },
    },
  ],
};

const fetched = (paths: readonly string[], prefix: string): boolean =>
  paths.some((path) => path.startsWith(prefix));

describe('asset record page', () => {
  const props = { params: params({ assetId: ID }) };

  it('shows every panel to a user who can manage, allocate and transfer', async () => {
    mockApi(routes());

    await renderPage(AssetPage(props));

    expect(screen.getByRole('heading', { name: 'Test laptop' })).toBeTruthy();
    expect(screen.getByText('€1,200.00')).toBeTruthy();
    expect(screen.getByText('16')).toBeTruthy();
    expect(screen.getByText('Yes')).toBeTruthy();
    expect(screen.getByText('No')).toBeTruthy();
    expect(screen.getByRole('form', { name: 'Allocate asset' })).toBeTruthy();
    // An unheld asset changes department; its current department is not offered.
    const transferForm = within(screen.getByRole('form', { name: 'Transfer asset' }));
    expect(transferForm.getByRole('option', { name: 'Operations (OPS)' })).toBeTruthy();
    expect(transferForm.queryByRole('option', { name: 'Finance (FIN)' })).toBeNull();
    expect(screen.getByRole('table', { name: 'Transfers of this asset' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'To another location' }).getAttribute('href')).toBe(
      `/transfers/${transfer.id}`,
    );
    expect(screen.getByRole('button', { name: 'Mark as lost' })).toBeTruthy();
    expect(screen.getByRole('form', { name: 'Edit asset' })).toBeTruthy();
    expect(screen.getByText('invoice.pdf')).toBeTruthy();
    expect(screen.getByRole('form', { name: 'Upload a document' })).toBeTruthy();
    expect(screen.getByText('Registered as Available')).toBeTruthy();
    expect(screen.getByText('Available → Lost')).toBeTruthy();
    expect(screen.getByText('Left on a train')).toBeTruthy();
  });

  it('shows a reader the asset without any action or choice loading', async () => {
    const api = mockApi(routes({}, ['assets.read']));

    await renderPage(AssetPage(props));

    expect(screen.getByRole('heading', { name: 'Test laptop' })).toBeTruthy();
    expect(screen.getByText('Not allocated.')).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Allocate asset' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Transfer' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Transfers' })).toBeNull();
    expect(screen.queryByRole('form', { name: 'Edit asset' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mark as lost' })).toBeNull();
    expect(screen.getByText('invoice.pdf')).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Upload a document' })).toBeNull();
    expect(fetched(api.paths, '/transfers')).toBe(false);
    expect(fetched(api.paths, '/employees')).toBe(false);
    expect(fetched(api.paths, '/departments')).toBe(false);
    expect(fetched(api.paths, '/locations')).toBe(false);
    expect(fetched(api.paths, '/asset-categories')).toBe(false);
  });

  it('shows the photo at the top, with an upload beside it for a manager (DOC-7)', async () => {
    const photoDocumentId = '00000000-0000-4000-8000-00000000f602';
    mockApi(
      routes({ [`/assets/${ID}`]: { ...asset, photoDocumentId } }, [
        'assets.read',
        'assets.manage',
      ]),
    );

    await renderPage(AssetPage(props));

    expect(screen.getByRole('img', { name: 'Photo of Test laptop' }).getAttribute('src')).toContain(
      `/api/v1/assets/${ID}/documents/${photoDocumentId}/view`,
    );
    expect(screen.getByRole('form', { name: 'Asset photo' })).toBeTruthy();
  });

  it('shows the category icon and no upload to a reader of an asset without a photo', async () => {
    mockApi(routes({}, ['assets.read']));

    await renderPage(AssetPage(props));

    expect(screen.getByRole('heading', { name: 'Photo' })).toBeTruthy();
    expect(screen.getByText('No photo yet. The icon shows the category: Laptop.')).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Asset photo' })).toBeNull();
  });

  it('hides documents from someone who sees the asset only as its holder', async () => {
    const api = mockApi(routes({}, ['assets.read.own']));

    await renderPage(AssetPage(props));

    expect(screen.getByRole('heading', { name: 'Test laptop' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Documents' })).toBeNull();
    expect(fetched(api.paths, `/assets/${ID}/documents`)).toBe(false);
  });

  it('shows the holder and offers employee and location transfers for an active allocation', async () => {
    const held: Asset = {
      ...asset,
      status: 'assigned',
      currentAssignment: {
        id: ASSIGNMENT_ID,
        status: 'active',
        employee: { id: HOLDER_ID, employeeCode: 'E-HOLD', fullName: 'Holder Person' },
      },
    };
    const api = mockApi(
      routes({ [`/assets/${ID}`]: held }, [
        'assets.read',
        'assignments.manage',
        'transfers.manage',
      ]),
    );

    await renderPage(AssetPage(props));

    expect(screen.getByText('Holder Person (E-HOLD)')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open allocation record' }).getAttribute('href')).toBe(
      `/assignments/${ASSIGNMENT_ID}`,
    );
    expect(screen.queryByRole('form', { name: 'Allocate asset' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel allocation' })).toBeNull();
    expect(screen.getByRole('form', { name: 'Transfer asset' })).toBeTruthy();
    expect(fetched(api.paths, '/employees')).toBe(true);
    expect(fetched(api.paths, '/departments')).toBe(false);
  });

  it('lets the holder acknowledge and the allocator cancel a pending allocation', async () => {
    const pending: Asset = {
      ...asset,
      status: 'reserved',
      currentAssignment: {
        id: ASSIGNMENT_ID,
        status: 'pending_acknowledgement',
        employee: { id: SELF_ID, employeeCode: 'E-TEST', fullName: 'Test Person' },
      },
    };
    const api = mockApi(
      routes({ [`/assets/${ID}`]: pending }, [
        'assets.read',
        'assignments.manage',
        'transfers.manage',
      ]),
    );

    await renderPage(AssetPage(props));

    expect(screen.getByRole('button', { name: 'Acknowledge receipt' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel allocation' })).toBeTruthy();
    // A pending allocation can only change location.
    expect(fetched(api.paths, '/employees')).toBe(false);
    expect(fetched(api.paths, '/departments')).toBe(false);
    expect(fetched(api.paths, '/locations')).toBe(true);
  });

  it('explains that only an Available asset can be allocated', async () => {
    const repairing: Asset = { ...asset, status: 'maintenance' };
    mockApi(
      routes({ [`/assets/${ID}`]: repairing }, [
        'assets.read',
        'assets.manage',
        'assignments.manage',
      ]),
    );

    await renderPage(AssetPage(props));

    expect(screen.getByText('Only an Available asset can be allocated.')).toBeTruthy();
    expect(screen.getByText("This asset's status changes through its workflow.")).toBeTruthy();
  });

  it('shows the warranty card, with contract forms only for warranty.manage (WAR-F04)', async () => {
    mockApi(routes({ [`/assets/${ID}/warranty`]: warranty }, ['assets.read', 'warranty.manage']));

    await renderPage(AssetPage(props));

    expect(screen.getByRole('heading', { name: 'Warranty and AMC' })).toBeTruthy();
    expect(screen.getByText('Active · 18 days left')).toBeTruthy();
    expect(screen.getByRole('table', { name: 'AMC contracts' })).toBeTruthy();
    expect(screen.getByText('Expires in 17 days')).toBeTruthy();
    expect(screen.getByText('€300.00')).toBeTruthy();
    expect(screen.getByRole('form', { name: 'Add AMC contract' })).toBeTruthy();
    expect(screen.getByRole('form', { name: 'Edit contract AMC-1' })).toBeTruthy();
  });

  it('shows the warranty card read-only to a reader without warranty.manage (WAR-F04)', async () => {
    mockApi(routes({ [`/assets/${ID}/warranty`]: warranty }, ['assets.read']));

    await renderPage(AssetPage(props));

    expect(screen.getByRole('heading', { name: 'Warranty and AMC' })).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Add AMC contract' })).toBeNull();
    expect(screen.queryByRole('form', { name: 'Edit contract AMC-1' })).toBeNull();
  });

  it('does not ask for the warranty without assets.read (WAR-F04)', async () => {
    const api = mockApi(routes({}, ['assets.read.department']));

    await renderPage(AssetPage(props));

    expect(screen.queryByRole('heading', { name: 'Warranty and AMC' })).toBeNull();
    expect(fetched(api.paths, `/assets/${ID}/warranty`)).toBe(false);
  });

  it('falls back when settings, history, documents and transfers cannot be read', async () => {
    mockApi(
      routes({
        '/settings': reply(500, apiError('INTERNAL')),
        [`/assets/${ID}/history`]: reply(500, apiError('INTERNAL')),
        [`/assets/${ID}/documents`]: reply(500, apiError('INTERNAL')),
        '/transfers': reply(500, apiError('INTERNAL')),
        [`/asset-categories/${CATEGORY_ID}`]: reply(500, apiError('INTERNAL')),
      }),
    );

    await renderPage(AssetPage(props));

    expect(screen.getByText('US$1,200.00')).toBeTruthy();
    expect(screen.getByText('No transfers yet.')).toBeTruthy();
    expect(screen.getByText('No history')).toBeTruthy();
    expect(screen.getByRole('form', { name: 'Edit asset' })).toBeTruthy();
  });

  it('says access is denied on a 403', async () => {
    mockApi({ '/auth/me': userWith([]), [`/assets/${ID}`]: reply(403, apiError('FORBIDDEN')) });

    await renderPage(AssetPage(props));

    expect(screen.getByText('You do not have access to this page')).toBeTruthy();
  });

  it('shows not-found for an unknown asset', async () => {
    mockApi({
      '/auth/me': userWith(EVERYTHING),
      [`/assets/${ID}`]: reply(404, apiError('NOT_FOUND')),
    });

    expect(await pageExit(AssetPage(props))).toBe('notFound');
  });

  describe('maintenance card (MNR-F02)', () => {
    const ticket: MaintenanceRequest = {
      id: '00000000-0000-4000-8000-00000000d901',
      asset: { id: ID, assetTag: asset.assetTag, name: asset.name, status: 'available' },
      issueDescription: 'Fan is loud',
      priority: 'critical',
      status: 'in_progress',
      assignedTo: null,
      serviceProvider: null,
      repairCost: null,
      startDate: '2026-12-14',
      completionDate: null,
      priorAssetStatus: 'available',
      resolutionNotes: null,
      cancelReason: null,
      raisedBy: { id: '00000000-0000-4000-8000-0000000000c1', email: 'holder@example.test' },
      createdAt: '2026-12-14T09:00:00.000Z',
      updatedAt: '2026-12-14T09:00:00.000Z',
    };
    const held = (employeeId: string): Asset => ({
      ...asset,
      status: 'assigned',
      currentAssignment: {
        id: ASSIGNMENT_ID,
        status: 'active',
        employee: { id: employeeId, employeeCode: 'E-HOLD', fullName: 'Holder Person' },
      },
    });

    it('lists the requests and offers the report form to a manager', async () => {
      const api = mockApi(
        routes({ '/maintenance-requests': pageOf([ticket]) }, [
          'assets.read',
          'maintenance.read',
          'maintenance.manage',
        ]),
      );

      await renderPage(AssetPage(props));

      expect(api.paths).toContain(`/maintenance-requests?assetId=${ID}&pageSize=20`);
      const table = within(
        screen.getByRole('table', { name: 'Maintenance requests for this asset' }),
      );
      expect(table.getByRole('link', { name: 'Fan is loud' }).getAttribute('href')).toBe(
        `/maintenance/${ticket.id}`,
      );
      expect(table.getByText('Critical')).toBeTruthy();
      expect(screen.getByRole('form', { name: 'Report a problem' })).toBeTruthy();
    });

    it('lets the holder report a problem without reading the queue', async () => {
      const api = mockApi(
        routes({ [`/assets/${ID}`]: held(SELF_ID) }, ['assets.read.own', 'maintenance.request']),
      );

      await renderPage(AssetPage(props));

      expect(fetched(api.paths, '/maintenance-requests')).toBe(false);
      expect(screen.getByRole('heading', { name: 'Maintenance' })).toBeTruthy();
      expect(screen.getByRole('form', { name: 'Report a problem' })).toBeTruthy();
    });

    it('does not offer the form to someone who does not hold the asset (MNT-1)', async () => {
      mockApi(
        routes({ [`/assets/${ID}`]: held(HOLDER_ID) }, [
          'assets.read.department',
          'maintenance.request',
        ]),
      );

      await renderPage(AssetPage(props));

      expect(screen.queryByRole('heading', { name: 'Maintenance' })).toBeNull();
      expect(screen.queryByRole('form', { name: 'Report a problem' })).toBeNull();
    });

    it('says when there are no requests, or when the list cannot be read', async () => {
      mockApi(
        routes({ '/maintenance-requests': reply(500, apiError('INTERNAL')) }, [
          'assets.read',
          'maintenance.read',
        ]),
      );

      await renderPage(AssetPage(props));

      expect(screen.getByText('No maintenance requests yet.')).toBeTruthy();
      expect(screen.queryByRole('form', { name: 'Report a problem' })).toBeNull();
    });
  });

  describe('retirement and lifecycle (RTR-F03 to RTR-F05)', () => {
    const retired: Asset = { ...asset, status: 'retired' };
    const retirement: AssetRetirement = {
      assetId: ID,
      reason: 'End of life',
      retirementDate: '2026-12-10',
      disposalMethod: 'recycled',
      disposalDate: null,
      disposalValue: '15.50',
      notes: null,
      retiredBy: 'manager@example.test',
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-10T10:00:00.000Z',
    };
    const lifecycle: AssetLifecycle = {
      currentStage: 'retirement',
      stages: [
        { stage: 'procurement', reachedAt: '2026-01-15T00:00:00.000Z' },
        { stage: 'registration', reachedAt: '2026-12-01T10:00:00.000Z' },
        { stage: 'available', reachedAt: '2026-12-01T10:00:00.000Z' },
        { stage: 'allocation', reachedAt: null },
        { stage: 'active_usage', reachedAt: null },
        { stage: 'maintenance', reachedAt: null },
        { stage: 'return', reachedAt: null },
        { stage: 'reallocation', reachedAt: null },
        { stage: 'retirement', reachedAt: '2026-12-10T10:00:00.000Z' },
      ],
    };
    const MANAGER = [...EVERYTHING, 'assets.retire', 'warranty.manage', 'maintenance.manage'];

    it('freezes a retired asset but keeps its documents and shows the retirement (RTR-F03)', async () => {
      mockApi(
        routes(
          {
            [`/assets/${ID}`]: retired,
            [`/assets/${ID}/retirement`]: retirement,
            [`/assets/${ID}/lifecycle`]: lifecycle,
            [`/assets/${ID}/warranty`]: warranty,
            '/maintenance-requests': pageOf([]),
          },
          MANAGER,
        ),
      );

      await renderPage(AssetPage(props));

      expect(screen.getByRole('heading', { name: 'Retirement' })).toBeTruthy();
      expect(screen.getByText('End of life')).toBeTruthy();
      expect(screen.getByText('Recycled', { selector: ':not(option)' })).toBeTruthy();
      expect(screen.getByText('€15.50')).toBeTruthy();
      expect(screen.getByRole('form', { name: 'Record disposal' })).toBeTruthy();
      expect(screen.queryByRole('form', { name: 'Edit asset' })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Status' })).toBeNull();
      expect(screen.queryByRole('form', { name: 'Allocate asset' })).toBeNull();
      expect(screen.queryByRole('form', { name: 'Transfer asset' })).toBeNull();
      expect(screen.queryByRole('form', { name: 'Report a problem' })).toBeNull();
      expect(screen.queryByRole('form', { name: 'Add AMC contract' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Retire asset' })).toBeNull();
      expect(screen.getByRole('form', { name: 'Upload a document' })).toBeTruthy();
    });

    it('shows the retirement read-only without assets.retire (RTR-F03)', async () => {
      mockApi(
        routes(
          {
            [`/assets/${ID}`]: retired,
            [`/assets/${ID}/retirement`]: retirement,
            [`/assets/${ID}/lifecycle`]: lifecycle,
          },
          ['assets.read'],
        ),
      );

      await renderPage(AssetPage(props));

      expect(screen.getByRole('heading', { name: 'Retirement' })).toBeTruthy();
      expect(screen.queryByRole('form', { name: 'Record disposal' })).toBeNull();
    });

    it('offers Retire only with assets.retire and a retirable status (RTR-F04)', async () => {
      mockApi(routes({ [`/assets/${ID}/lifecycle`]: lifecycle }, [...EVERYTHING, 'assets.retire']));
      await renderPage(AssetPage(props));
      expect(screen.getByRole('button', { name: 'Retire asset' })).toBeTruthy();
      cleanup();

      mockApi(routes({}, EVERYTHING));
      await renderPage(AssetPage(props));
      expect(screen.queryByRole('heading', { name: 'Retire' })).toBeNull();
      cleanup();

      const held: Asset = { ...asset, status: 'assigned' };
      mockApi(routes({ [`/assets/${ID}`]: held }, ['assets.read', 'assets.retire']));
      await renderPage(AssetPage(props));
      expect(screen.queryByRole('button', { name: 'Retire asset' })).toBeNull();
      expect(screen.getByText("Process the asset's return before retiring it.")).toBeTruthy();
    });

    it('lists the nine lifecycle stages and marks the current one (RTR-F05)', async () => {
      mockApi(routes({ [`/assets/${ID}/lifecycle`]: lifecycle }, ['assets.read']));

      await renderPage(AssetPage(props));

      const table = within(screen.getByRole('table', { name: 'Lifecycle stages' }));
      expect(table.getAllByRole('row')).toHaveLength(10);
      expect(table.getByText('Active usage')).toBeTruthy();
      expect(table.getAllByText('Not reached')).toHaveLength(5);
      expect(table.getAllByText('Current')).toHaveLength(1);
      expect(screen.queryByText(/outside the lifecycle/)).toBeNull();
    });

    it('explains that a lost asset has no current stage (RTR-F05)', async () => {
      mockApi(
        routes({ [`/assets/${ID}/lifecycle`]: { ...lifecycle, currentStage: null } }, [
          'assets.read',
        ]),
      );

      await renderPage(AssetPage(props));

      expect(
        screen.getByText('The asset is lost, so it is outside the lifecycle for now.'),
      ).toBeTruthy();
      expect(screen.queryByText('Current')).toBeNull();
    });
  });

  describe('depreciation (DPR-F01, DPR-F03, DPR-F04)', () => {
    const depreciation: AssetDepreciation = {
      assetId: ID,
      usefulLifeYears: 5,
      residualValue: '200.00',
      configured: true,
      missing: [],
      purchaseCost: '1200.00',
      startDate: '2026-01-15',
      endDate: '2031-01-15',
      asOf: '2027-07-15',
      monthsElapsed: 18,
      annualDepreciation: '200.00',
      accumulatedDepreciation: '300.00',
      bookValue: '900.00',
      fullyDepreciated: false,
      schedule: [
        {
          year: 1,
          startDate: '2026-01-15',
          endDate: '2027-01-15',
          depreciation: '200.00',
          closingBookValue: '1000.00',
        },
      ],
      updatedAt: '2026-12-01T10:00:00.000Z',
    };

    it('shows the figures and the settings form to a manager (DPR-F01)', async () => {
      mockApi(
        routes({ [`/assets/${ID}/depreciation`]: depreciation }, [
          ...EVERYTHING,
          'depreciation.read',
          'depreciation.manage',
        ]),
      );

      await renderPage(AssetPage(props));

      expect(screen.getByRole('heading', { name: 'Depreciation' })).toBeTruthy();
      expect(screen.getByText('€900.00')).toBeTruthy();
      expect(screen.getByRole('table', { name: 'Depreciation schedule' })).toBeTruthy();
      expect(screen.getByRole('form', { name: 'Depreciation settings' })).toBeTruthy();
    });

    it('keeps the figures but hides the form on a retired asset (DPR-F03)', async () => {
      mockApi(
        routes(
          {
            [`/assets/${ID}`]: { ...asset, status: 'retired' },
            [`/assets/${ID}/depreciation`]: depreciation,
          },
          ['assets.read', 'depreciation.read', 'depreciation.manage'],
        ),
      );

      await renderPage(AssetPage(props));

      expect(screen.getByRole('heading', { name: 'Depreciation' })).toBeTruthy();
      expect(screen.queryByRole('form', { name: 'Depreciation settings' })).toBeNull();
    });

    it('neither asks for nor shows depreciation without depreciation.read (DPR-F04)', async () => {
      const { paths } = mockApi(routes({}, ['assets.read']));

      await renderPage(AssetPage(props));

      expect(screen.queryByRole('heading', { name: 'Depreciation' })).toBeNull();
      expect(paths.some((path) => path.endsWith('/depreciation'))).toBe(false);
    });

    it('shows nothing when the figures cannot be read', async () => {
      mockApi(
        routes({ [`/assets/${ID}/depreciation`]: reply(500, apiError('INTERNAL')) }, [
          'assets.read',
          'depreciation.read',
        ]),
      );

      await renderPage(AssetPage(props));

      expect(screen.queryByRole('heading', { name: 'Depreciation' })).toBeNull();
    });
  });
});
