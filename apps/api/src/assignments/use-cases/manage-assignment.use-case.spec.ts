import { AuditService } from '../../audit/audit.service';
import { AppError } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { PrismaService } from '../../database/prisma.service';
import type {
  AllocatableAsset,
  AllocatableEmployee,
  AssignmentRecord,
  AssignmentRepository,
} from '../assignment.repository';
import { ManageAssignmentUseCase } from './manage-assignment.use-case';
import type { NotificationService } from '../../notifications/notification.service';

const ORIGIN: RequestOrigin = { ipAddress: '127.0.0.1', traceId: 'trace-1', userAgent: undefined };
const TRANSACTION = { name: 'transaction' };

function auth(permissions: string[], employeeId?: string): AuthContext {
  return {
    userId: 'user-1',
    email: 'caller@example.test',
    roleCodes: [],
    permissions: new Set(permissions),
    mustChangePassword: false,
    employeeId,
    departmentId: undefined,
  };
}

function record(status: AssignmentRecord['status']): AssignmentRecord {
  const at = new Date('2026-12-01T00:00:00.000Z');
  return {
    id: 'assignment-1',
    status,
    allocatedOn: at,
    conditionAtAllocation: 'GOOD',
    remarks: null,
    allocatedAt: at,
    decidedAt: null,
    decisionReason: null,
    acknowledgedAt: null,
    cancelledAt: null,
    cancelReason: null,
    updatedAt: at,
    asset: { id: 'asset-1', assetTag: 'AST-MONITOR-000001', name: 'Synthetic' },
    employee: { id: 'employee-1', employeeCode: 'E-1', fullName: 'Synthetic', departmentId: null },
    allocatedBy: { email: 'manager@example.test' },
    decidedBy: null,
    cancelledBy: null,
  };
}

const ASSET: AllocatableAsset = {
  id: 'asset-1',
  status: 'AVAILABLE',
  purchaseDate: null,
  categoryActive: true,
};
const EMPLOYEE: AllocatableEmployee = { id: 'employee-1', active: true, departmentId: null };

/** Fakes for the race guards: each conditional write reports that someone else got there first. */
function setup(current: AssignmentRecord | null) {
  const repository = {
    findAllocatableAsset: jest.fn().mockResolvedValue(ASSET),
    findEmployee: jest.fn().mockResolvedValue(EMPLOYEE),
    approvalEnabled: jest.fn().mockResolvedValue({ enabled: false, timeZone: 'UTC' }),
    moveAsset: jest.fn().mockResolvedValue(false),
    create: jest.fn(),
    addAssetEvent: jest.fn(),
    findById: jest.fn().mockResolvedValue(current),
    step: jest.fn().mockResolvedValue(record('ACTIVE')),
  };
  const prisma = {
    $transaction: (work: (transaction: unknown) => Promise<unknown>) => work(TRANSACTION),
  };
  const audit = new AuditService();
  const write = jest.spyOn(audit, 'record').mockResolvedValue(undefined);
  // The fakes implement only what the use case calls; the casts adapt them to the class types.
  const useCase = new ManageAssignmentUseCase(
    prisma as unknown as PrismaService,
    repository as unknown as AssignmentRepository,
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

describe('ManageAssignmentUseCase race guards (T79)', () => {
  it('refuses an allocation when the asset stopped being Available mid-transaction', async () => {
    const { useCase, repository, write } = setup(null);

    const error = await failure(
      useCase.allocate(
        auth(['assignments.manage']),
        {
          assetId: 'asset-1',
          employeeId: 'employee-1',
          allocatedOn: '2026-01-01',
          condition: 'good',
          remarks: null,
        },
        ORIGIN,
      ),
    );

    expect(error.getStatus()).toBe(409);
    expect(error.code).toBe('ASSET_NOT_AVAILABLE');
    expect(repository.create).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses a step when the assignment was changed by someone else', async () => {
    const { useCase, repository, write } = setup(record('PENDING_ACKNOWLEDGEMENT'));
    repository.step.mockResolvedValue(null);

    const error = await failure(
      useCase.acknowledge(auth(['assignments.acknowledge'], 'employee-1'), 'assignment-1', ORIGIN),
    );

    expect(error.getStatus()).toBe(409);
    expect(error.code).toBe('INVALID_ASSIGNMENT_STATE');
    expect(repository.moveAsset).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses a step when the asset is no longer Reserved', async () => {
    const { useCase, repository, write } = setup(record('PENDING_ACKNOWLEDGEMENT'));

    const error = await failure(
      useCase.cancel(auth(['assignments.manage']), 'assignment-1', 'Synthetic', ORIGIN),
    );

    expect(error.getStatus()).toBe(409);
    expect(error.code).toBe('INVALID_ASSIGNMENT_STATE');
    expect(repository.moveAsset).toHaveBeenCalledWith(
      TRANSACTION,
      'asset-1',
      'RESERVED',
      'AVAILABLE',
    );
    expect(repository.addAssetEvent).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });
});
