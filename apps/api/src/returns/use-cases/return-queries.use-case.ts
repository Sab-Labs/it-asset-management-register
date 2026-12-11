import { Injectable, Logger } from '@nestjs/common';
import { isAssignmentVisible, resolveAssignmentScope } from '../../assignments/assignment-scope';
import { forbidden, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { PageResult } from '../../common/pagination';
import { ReturnRepository } from '../return.repository';
import type { ReturnListFilter, ReturnRecord } from '../return.repository';

/** RET-5: returns are read with the scopes of the assignments they close. */
@Injectable()
export class ReturnQueriesUseCase {
  private readonly logger = new Logger(ReturnQueriesUseCase.name);

  constructor(private readonly returns: ReturnRepository) {}

  list(auth: AuthContext, filter: ReturnListFilter): Promise<PageResult<ReturnRecord>> {
    return this.returns.list(filter, resolveAssignmentScope(auth));
  }

  /** The caller's own returns (REQ §3.5). */
  mine(auth: AuthContext, filter: ReturnListFilter): Promise<PageResult<ReturnRecord>> {
    if (auth.employeeId === undefined) {
      throw forbidden();
    }
    return this.returns.list(filter, { kind: 'own', employeeId: auth.employeeId });
  }

  /** Out-of-scope returns are reported as not found, and the attempt is logged (T88). */
  async getById(auth: AuthContext, id: string, origin: RequestOrigin): Promise<ReturnRecord> {
    const scope = resolveAssignmentScope(auth);
    const found = await this.returns.findById(id);
    if (found === null) {
      throw notFound('Return not found');
    }
    const visible = isAssignmentVisible(scope, {
      employeeId: found.assignment.employee.id,
      employeeDepartmentId: found.assignment.employee.departmentId,
    });
    if (!visible) {
      this.logger.warn({
        event: 'authz.denied',
        traceId: origin.traceId,
        status: 404,
        code: 'NOT_FOUND',
        entityType: 'return',
        entityId: id,
        actorId: auth.userId,
      });
      throw notFound('Return not found');
    }
    return found;
  }
}
