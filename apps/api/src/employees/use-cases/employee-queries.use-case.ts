import { Injectable } from '@nestjs/common';
import { forbidden, notFound } from '../../common/app-error';
import type { AuthContext } from '../../common/app-request';
import type { PageResult } from '../../common/pagination';
import { EmployeeRepository } from '../employee.repository';
import type { EmployeeListFilter, EmployeeRecord } from '../employee.repository';

/** Which employees the caller may see: everyone, one department, or nobody. */
type EmployeeScope =
  { kind: 'all' } | { kind: 'department'; departmentId: string } | { kind: 'none' };

export function resolveEmployeeScope(auth: AuthContext): EmployeeScope {
  if (auth.permissions.has('employees.read')) {
    return { kind: 'all' };
  }
  if (auth.permissions.has('employees.read.department')) {
    // A department manager without a department of their own sees nobody, not everybody.
    return auth.departmentId === undefined
      ? { kind: 'none' }
      : { kind: 'department', departmentId: auth.departmentId };
  }
  throw forbidden();
}

@Injectable()
export class EmployeeQueriesUseCase {
  constructor(private readonly employees: EmployeeRepository) {}

  async list(auth: AuthContext, filter: EmployeeListFilter): Promise<PageResult<EmployeeRecord>> {
    const scope = resolveEmployeeScope(auth);
    if (scope.kind === 'all') {
      return this.employees.list(filter);
    }
    const asksForOtherDepartment =
      scope.kind === 'department' &&
      filter.departmentId !== undefined &&
      filter.departmentId !== scope.departmentId;
    if (scope.kind === 'none' || asksForOtherDepartment) {
      return { items: [], totalItems: 0 };
    }
    return this.employees.list({ ...filter, departmentId: scope.departmentId });
  }

  /** Out-of-scope records are reported as not found, so their existence is not revealed. */
  async getById(auth: AuthContext, id: string): Promise<EmployeeRecord> {
    const scope = resolveEmployeeScope(auth);
    const employee = await this.employees.findById(id);
    const isVisible =
      employee !== null &&
      (scope.kind === 'all' ||
        (scope.kind === 'department' && employee.department?.id === scope.departmentId));
    if (!isVisible) {
      throw notFound('Employee not found');
    }
    return employee;
  }
}
