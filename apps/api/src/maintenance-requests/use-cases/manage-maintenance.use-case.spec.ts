import { Logger } from '@nestjs/common';
import type { ManageDocumentsUseCase } from '../../assets/documents/manage-documents.use-case';
import { AuditService } from '../../audit/audit.service';
import { AppError } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { PrismaService } from '../../database/prisma.service';
import type { MaintenanceRecord, MaintenanceRepository } from '../maintenance.repository';
import { ManageMaintenanceUseCase } from './manage-maintenance.use-case';
import { MaintenanceQueriesUseCase } from './maintenance-queries.use-case';
import type { NotificationService } from '../../notifications/notification.service';

const ORIGIN: RequestOrigin = { ipAddress: '127.0.0.1', traceId: 'trace-1', userAgent: undefined };
const TRANSACTION = { name: 'transaction' };
const ID = 'request-1';
const DETAILS = {
  priority: 'high' as const,
  serviceProvider: null,
  repairCost: null,
  expectedUpdatedAt: '2026-12-14T09:00:00.000Z',
};

function caller(userId: string, permissions: readonly string[]): AuthContext {
  return {
    userId,
    email: `${userId}@example.test`,
    roleCodes: [],
    permissions: new Set(permissions),
    mustChangePassword: false,
    employeeId: undefined,
    departmentId: undefined,
  };
}

const MANAGER = caller('manager', ['maintenance.read', 'maintenance.manage']);
const READER = caller('reader', ['maintenance.read']);
const TECH = caller('tech', ['maintenance.work']);
const REQUESTER = caller('requester', ['maintenance.request']);

function ticket(changes: Partial<MaintenanceRecord> = {}): MaintenanceRecord {
  const at = new Date('2026-12-14T09:00:00.000Z');
  return {
    id: ID,
    issueDescription: 'Synthetic fault',
    priority: 'MEDIUM',
    status: 'IN_PROGRESS',
    assignedToId: 'other-tech',
    serviceProvider: null,
    repairCost: null,
    startDate: new Date('2026-12-14T00:00:00.000Z'),
    completionDate: null,
    priorAssetStatus: 'AVAILABLE',
    resolutionNotes: null,
    cancelReason: null,
    raisedById: 'requester',
    createdAt: at,
    updatedAt: at,
    asset: {
      id: 'asset-1',
      assetTag: 'AST-LAPTOP-000001',
      name: 'Synthetic',
      status: 'MAINTENANCE',
      departmentId: null,
      assignments: [],
    },
    assignedTo: { id: 'other-tech', email: 'other-tech@example.test' },
    raisedBy: { id: 'requester', email: 'requester@example.test' },
    ...changes,
  };
}

/** Fakes for the race and object guards: the repository answers what each case needs. */
function setup(current: MaintenanceRecord | null) {
  const repository = {
    findById: jest.fn().mockResolvedValue(current),
    step: jest.fn().mockResolvedValue(current),
    moveAsset: jest.fn().mockResolvedValue(true),
    addAssetEvent: jest.fn(),
    addEvent: jest.fn(),
    timeZone: jest.fn().mockResolvedValue('UTC'),
    holderOf: jest.fn().mockResolvedValue(null),
    updateDetails: jest.fn().mockResolvedValue(current),
  };
  const prisma = {
    $transaction: (work: (transaction: unknown) => Promise<unknown>) => work(TRANSACTION),
  };
  const audit = new AuditService();
  const write = jest.spyOn(audit, 'record').mockResolvedValue(undefined);
  // The fakes implement only what the use case calls; the casts adapt them to the class types.
  const requests = repository as unknown as MaintenanceRepository;
  const useCase = new ManageMaintenanceUseCase(
    prisma as unknown as PrismaService,
    requests,
    new MaintenanceQueriesUseCase(requests),
    {} as unknown as ManageDocumentsUseCase,
    audit,
    // Notifications have their own tests; here they only need to accept the call.
    { notify: () => Promise.resolve() } as unknown as NotificationService,
  );
  return { useCase, repository, write };
}

async function failure(work: Promise<unknown>): Promise<AppError> {
  try {
    await work;
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected the step to fail');
}

beforeEach(() => {
  // Hidden tickets log an authz.denied warning; keep the test output quiet.
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('ManageMaintenanceUseCase race guards (MNR-U07, T107, T108)', () => {
  it('refuses to complete a request whose start was undone meanwhile', async () => {
    const { useCase, repository, write } = setup(ticket({ startDate: null }));

    const error = await failure(
      useCase.complete(
        MANAGER,
        ID,
        { completionDate: '2026-12-14', resolutionNotes: 'Fixed' },
        ORIGIN,
      ),
    );

    expect(error.code).toBe('INVALID_MAINTENANCE_STATE');
    expect(repository.step).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses a step when the request changed between read and write', async () => {
    const { useCase, repository, write } = setup(ticket());
    repository.step.mockResolvedValue(null);

    const error = await failure(useCase.pause(MANAGER, ID, null, ORIGIN));

    expect(error.code).toBe('INVALID_MAINTENANCE_STATE');
    expect(repository.addEvent).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses to restore an asset when the recorded prior status is missing', async () => {
    const { useCase, repository } = setup(ticket({ priorAssetStatus: null }));

    const error = await failure(useCase.cancel(MANAGER, ID, 'No longer needed', ORIGIN));

    expect(error.code).toBe('INVALID_MAINTENANCE_STATE');
    expect(repository.moveAsset).not.toHaveBeenCalled();
  });

  it('refuses to start when the asset changed status meanwhile', async () => {
    const { useCase, repository, write } = setup(
      ticket({
        status: 'ASSIGNED',
        startDate: null,
        priorAssetStatus: null,
        asset: { ...ticket().asset, status: 'AVAILABLE' },
      }),
    );
    repository.moveAsset.mockResolvedValue(false);

    const error = await failure(useCase.start(MANAGER, ID, ORIGIN));

    expect(error.code).toBe('ASSET_NOT_SERVICEABLE');
    expect(repository.addAssetEvent).not.toHaveBeenCalled();
    expect(repository.step).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });
});

describe('ManageMaintenanceUseCase object checks (MNR-S03, T104, T112)', () => {
  it('answers 404 for an unknown request on an update', async () => {
    const { useCase } = setup(null);

    const error = await failure(useCase.updateDetails(MANAGER, ID, DETAILS, ORIGIN));

    expect(error.getStatus()).toBe(404);
  });

  it('hides a ticket outside the technician scope on an update', async () => {
    const { useCase, repository } = setup(ticket());

    const error = await failure(useCase.updateDetails(TECH, ID, DETAILS, ORIGIN));

    expect(error.getStatus()).toBe(404);
    expect(repository.updateDetails).not.toHaveBeenCalled();
  });

  it('hides an update from a reader who cannot work the ticket', async () => {
    const { useCase, repository } = setup(ticket());

    const error = await failure(useCase.updateDetails(READER, ID, DETAILS, ORIGIN));

    expect(error.getStatus()).toBe(404);
    expect(repository.updateDetails).not.toHaveBeenCalled();
  });

  it('hides service reports from the requester of the ticket (MNT-6)', async () => {
    const { useCase } = setup(ticket({ status: 'OPEN', assignedToId: null, assignedTo: null }));

    const error = await failure(useCase.listDocuments(REQUESTER, ID, ORIGIN));

    expect(error.getStatus()).toBe(404);
  });
});
