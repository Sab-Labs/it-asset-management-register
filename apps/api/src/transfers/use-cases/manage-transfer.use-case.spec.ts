import { AuditService } from '../../audit/audit.service';
import { AppError } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { PrismaService } from '../../database/prisma.service';
import type { TransferRecord, TransferRepository } from '../transfer.repository';
import { ManageTransferUseCase } from './manage-transfer.use-case';
import type { NotificationService } from '../../notifications/notification.service';

const ORIGIN: RequestOrigin = { ipAddress: '127.0.0.1', traceId: 'trace-1', userAgent: undefined };
const TRANSACTION = { name: 'transaction' };

function auth(permissions: string[], employeeId?: string, departmentId?: string): AuthContext {
  return {
    userId: 'user-1',
    email: 'caller@example.test',
    roleCodes: [],
    permissions: new Set(permissions),
    mustChangePassword: false,
    employeeId,
    departmentId,
  };
}

function record(status: TransferRecord['status']): TransferRecord {
  const at = new Date('2026-12-01T00:00:00.000Z');
  return {
    id: 'transfer-1',
    kind: 'EMPLOYEE',
    status,
    transferDate: at,
    reason: 'Synthetic reason',
    requestedAt: at,
    decidedAt: null,
    decisionReason: null,
    acknowledgedAt: null,
    cancelledAt: null,
    cancelReason: null,
    completedAt: null,
    updatedAt: at,
    fromAssignmentId: 'assignment-old',
    toAssignmentId: null,
    fromEmployeeId: 'sender',
    toEmployeeId: 'receiver',
    fromDepartmentId: 'd1',
    toDepartmentId: 'd2',
    asset: { id: 'asset-1', assetTag: 'AST-MONITOR-000001', name: 'Synthetic', condition: 'GOOD' },
    fromEmployee: { id: 'sender', employeeCode: 'E-1', fullName: 'Sender', departmentId: 'd1' },
    toEmployee: { id: 'receiver', employeeCode: 'E-2', fullName: 'Receiver', departmentId: 'd2' },
    fromDepartment: { id: 'd1', code: 'IT', name: 'IT' },
    toDepartment: { id: 'd2', code: 'HR', name: 'HR' },
    fromLocation: null,
    toLocation: null,
    requestedBy: { email: 'manager@example.test' },
    decidedBy: null,
    cancelledBy: null,
  };
}

/** Fakes for the race guards: each conditional write reports that someone else got there first. */
function setup(current: TransferRecord) {
  const repository = {
    findById: jest.fn().mockResolvedValue(current),
    isInRepair: jest.fn().mockResolvedValue(false),
    step: jest.fn().mockResolvedValue(null),
    closeAssignment: jest.fn().mockResolvedValue(true),
    createAssignment: jest.fn().mockResolvedValue({ id: 'assignment-new' }),
    placeAsset: jest.fn(),
    addAssetEvent: jest.fn(),
  };
  const prisma = {
    $transaction: (work: (transaction: unknown) => Promise<unknown>) => work(TRANSACTION),
  };
  const audit = new AuditService();
  const write = jest.spyOn(audit, 'record').mockResolvedValue(undefined);
  // The fakes implement only what the use case calls; the casts adapt them to the class types.
  const useCase = new ManageTransferUseCase(
    prisma as unknown as PrismaService,
    repository as unknown as TransferRepository,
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

describe('ManageTransferUseCase race guards (TRF-U06, T91)', () => {
  it('refuses the hand-over when the holder no longer has the asset', async () => {
    const { useCase, repository, write } = setup(record('PENDING_ACKNOWLEDGEMENT'));
    repository.closeAssignment.mockResolvedValue(false);

    const error = await failure(
      useCase.acknowledge(auth(['assignments.acknowledge'], 'receiver'), 'transfer-1', ORIGIN),
    );

    expect(error.getStatus()).toBe(409);
    expect(error.code).toBe('INVALID_TRANSFER_STATE');
    expect(repository.closeAssignment).toHaveBeenCalledWith(TRANSACTION, 'assignment-old');
    expect(repository.createAssignment).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses the hand-over when the transfer was changed by someone else', async () => {
    const { useCase, repository, write } = setup(record('PENDING_ACKNOWLEDGEMENT'));

    const error = await failure(
      useCase.acknowledge(auth(['assignments.acknowledge'], 'receiver'), 'transfer-1', ORIGIN),
    );

    expect(error.getStatus()).toBe(409);
    expect(error.code).toBe('INVALID_TRANSFER_STATE');
    expect(repository.placeAsset).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses an approval when the transfer was changed by someone else', async () => {
    const { useCase, write } = setup(record('PENDING_APPROVAL'));

    const error = await failure(
      useCase.approve(auth(['transfers.approve'], 'approver', 'd2'), 'transfer-1', null, ORIGIN),
    );

    expect(error.getStatus()).toBe(409);
    expect(error.code).toBe('INVALID_TRANSFER_STATE');
    expect(write).not.toHaveBeenCalled();
  });
});
