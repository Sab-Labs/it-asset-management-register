import { Injectable, Logger } from '@nestjs/common';
import { forbidden, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { PageResult } from '../../common/pagination';
import { isAssignmentVisible, resolveAssignmentScope } from '../assignment-scope';
import { AssignmentRepository } from '../assignment.repository';
import type { AssignmentListFilter, AssignmentRecord } from '../assignment.repository';

@Injectable()
export class AssignmentQueriesUseCase {
  private readonly logger = new Logger(AssignmentQueriesUseCase.name);

  constructor(private readonly assignments: AssignmentRepository) {}

  /** The scope is applied by the query on top of the caller's filters. */
  list(auth: AuthContext, filter: AssignmentListFilter): Promise<PageResult<AssignmentRecord>> {
    return this.assignments.list(filter, resolveAssignmentScope(auth));
  }

  /** The caller's own assignments, current and past (REQ §3.5). */
  mine(auth: AuthContext, filter: AssignmentListFilter): Promise<PageResult<AssignmentRecord>> {
    if (auth.employeeId === undefined) {
      throw forbidden();
    }
    return this.assignments.list(filter, { kind: 'own', employeeId: auth.employeeId });
  }

  /** Out-of-scope assignments are reported as not found, and the attempt is logged (T82). */
  async getById(auth: AuthContext, id: string, origin: RequestOrigin): Promise<AssignmentRecord> {
    const scope = resolveAssignmentScope(auth);
    const assignment = await this.assignments.findById(id);
    if (assignment === null) {
      throw notFound('Assignment not found');
    }
    const visible = isAssignmentVisible(scope, {
      employeeId: assignment.employee.id,
      employeeDepartmentId: assignment.employee.departmentId,
    });
    if (!visible) {
      this.logger.warn({
        event: 'authz.denied',
        traceId: origin.traceId,
        status: 404,
        code: 'NOT_FOUND',
        entityType: 'assignment',
        entityId: id,
        actorId: auth.userId,
      });
      throw notFound('Assignment not found');
    }
    return assignment;
  }
}
