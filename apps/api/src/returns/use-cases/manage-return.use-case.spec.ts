import { AuditService } from '../../audit/audit.service';
import { AppError } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { PrismaService } from '../../database/prisma.service';
import type { ReturnRecord, ReturnRepository, ReturnableAssignment } from '../return.repository';
import { ManageReturnUseCase } from './manage-return.use-case';
import type { NotificationService } from '../../notifications/notification.service';

const ORIGIN: RequestOrigin = { ipAddress: '127.0.0.1', traceId: 'trace-1', userAgent: undefined };
const TRANSACTION = { name: 'transaction' };
const MANAGER: AuthContext = {
  userId: 'user-1',
  email: 'manager@example.test',
  roleCodes: [],
  permissions: new Set(['returns.manage']),
  mustChangePassword: false,
  employeeId: undefined,
  departmentId: undefined,
};

const ASSIGNMENT: ReturnableAssignment = {
  id: 'assignment-1',
  status: 'ACTIVE',
  assetId: 'asset-1',
  employeeId: 'employee-1',
  allocatedOn: new Date('2026-01-01T00:00:00.000Z'),
};

function pending(): ReturnRecord {
  const at = new Date('2026-12-01T00:00:00.000Z');
  return {
    id: 'return-1',
    status: 'PENDING_INSPECTION',
    returnedOn: at,
    conditionAtReturn: 'GOOD',
    missingItems: null,
    damageNotes: null,
    remarks: null,
    processedAt: at,
    inspectionOutcome: null,
    inspectionCondition: null,
    inspectionNotes: null,
    inspectedAt: null,
    acknowledgedAt: null,
    updatedAt: at,
    assignment: {
      id: 'assignment-1',
      asset: { id: 'asset-1', assetTag: 'AST-LAPTOP-000001', name: 'Synthetic' },
      employee: {
        id: 'employee-1',
        employeeCode: 'E-1',
        fullName: 'Synthetic',
        departmentId: null,
      },
    },
    processedBy: { email: 'manager@example.test' },
    inspectedBy: null,
  };
}

/** Fakes for the race guards: each conditional write reports that someone else got there first. */
function setup() {
  const repository = {
    findAssignment: jest.fn().mockResolvedValue(ASSIGNMENT),
    timeZone: jest.fn().mockResolvedValue('UTC'),
    hasOpenTransfer: jest.fn().mockResolvedValue(false),
    isInRepair: jest.fn().mockResolvedValue(false),
    closeAssignment: jest.fn().mockResolvedValue(true),
    moveAsset: jest.fn().mockResolvedValue(false),
    create: jest.fn(),
    addAssetEvent: jest.fn(),
    findById: jest.fn().mockResolvedValue(pending()),
    inspect: jest.fn().mockResolvedValue(pending()),
  };
  const prisma = {
    $transaction: (work: (transaction: unknown) => Promise<unknown>) => work(TRANSACTION),
  };
  const audit = new AuditService();
  const write = jest.spyOn(audit, 'record').mockResolvedValue(undefined);
  // The fakes implement only what the use case calls; the casts adapt them to the class types.
  const useCase = new ManageReturnUseCase(
    prisma as unknown as PrismaService,
    repository as unknown as ReturnRepository,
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

describe('ManageReturnUseCase race guards (RET-U04, T86, T87)', () => {
  const input = {
    assignmentId: 'assignment-1',
    returnedOn: '2026-01-02',
    condition: 'good',
    missingItems: null,
    damageNotes: null,
    remarks: null,
  } as const;

  it('refuses a return when the assignment was closed mid-transaction', async () => {
    const { useCase, repository, write } = setup();
    repository.closeAssignment.mockResolvedValue(false);

    const error = await failure(useCase.process(MANAGER, input, ORIGIN));

    expect(error.getStatus()).toBe(409);
    expect(error.code).toBe('ASSIGNMENT_NOT_ACTIVE');
    expect(repository.moveAsset).not.toHaveBeenCalled();
    expect(repository.create).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses a return when the asset is no longer Assigned', async () => {
    const { useCase, repository, write } = setup();

    const error = await failure(useCase.process(MANAGER, input, ORIGIN));

    expect(error.code).toBe('ASSIGNMENT_NOT_ACTIVE');
    expect(repository.create).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses an inspection when the return was inspected by someone else', async () => {
    const { useCase, repository, write } = setup();
    repository.inspect.mockResolvedValue(null);

    const error = await failure(
      useCase.inspect(
        MANAGER,
        'return-1',
        { outcome: 'available', condition: 'good', notes: null },
        ORIGIN,
      ),
    );

    expect(error.getStatus()).toBe(409);
    expect(error.code).toBe('INVALID_RETURN_STATE');
    expect(repository.moveAsset).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses an inspection when the asset left Pending inspection', async () => {
    const { useCase, repository, write } = setup();

    const error = await failure(
      useCase.inspect(
        MANAGER,
        'return-1',
        { outcome: 'maintenance', condition: 'fair', notes: null },
        ORIGIN,
      ),
    );

    expect(error.code).toBe('INVALID_RETURN_STATE');
    expect(repository.moveAsset).toHaveBeenCalledWith(
      TRANSACTION,
      'asset-1',
      'PENDING_INSPECTION',
      'MAINTENANCE',
      'FAIR',
    );
    expect(repository.addAssetEvent).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('checks the notes before touching the database', async () => {
    const { useCase, repository } = setup();

    const error = await failure(
      useCase.inspect(
        MANAGER,
        'return-1',
        { outcome: 'lost', condition: 'damaged', notes: null },
        ORIGIN,
      ),
    );

    expect(error.code).toBe('NOTES_REQUIRED');
    expect(repository.findById).not.toHaveBeenCalled();
  });
});
