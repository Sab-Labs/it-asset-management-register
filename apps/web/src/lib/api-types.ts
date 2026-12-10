// Shapes of the API responses the web app reads. They mirror the API's response DTOs.

export interface ApiErrorBody {
  readonly code: string;
  readonly message: string;
  readonly traceId: string;
  readonly details?: readonly string[];
}

export interface PageMeta {
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly totalPages: number;
}

export interface Page<Item> extends PageMeta {
  readonly items: readonly Item[];
}

export interface RoleSummary {
  readonly code: string;
  readonly name: string;
}

export interface CurrentUser {
  readonly id: string;
  readonly email: string;
  readonly mustChangePassword: boolean;
  readonly roles: readonly RoleSummary[];
  readonly permissions: readonly string[];
  readonly employee: {
    readonly id: string;
    readonly employeeCode: string;
    readonly fullName: string;
    readonly departmentId: string | null;
    readonly departmentName: string | null;
  } | null;
}

export interface UserEmployee {
  readonly id: string;
  readonly employeeCode: string;
  readonly fullName: string;
  readonly designation: string | null;
  readonly contactNumber: string | null;
  readonly departmentId: string | null;
  readonly departmentName: string | null;
}

export interface User {
  readonly id: string;
  readonly email: string;
  readonly isActive: boolean;
  readonly mustChangePassword: boolean;
  readonly isLocked: boolean;
  readonly lastLoginAt: string | null;
  readonly roles: readonly RoleSummary[];
  readonly employee: UserEmployee | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface Role extends RoleSummary {
  readonly isSystem: boolean;
  readonly permissions: readonly { readonly code: string; readonly description: string }[];
}
