import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthContext } from '../common/app-request';
import { REQUIRED_ANY_PERMISSION_KEY, REQUIRED_PERMISSIONS_KEY } from './auth.decorators';
import { PermissionsGuard } from './permissions.guard';

function createContext(
  required: string[] | undefined,
  auth: AuthContext | undefined,
  anyOf?: string[],
): ExecutionContext {
  const handler = (): void => undefined;
  if (required !== undefined) {
    Reflect.defineMetadata(REQUIRED_PERMISSIONS_KEY, required, handler);
  }
  if (anyOf !== undefined) {
    Reflect.defineMetadata(REQUIRED_ANY_PERMISSION_KEY, anyOf, handler);
  }
  return {
    getHandler: () => handler,
    getClass: () => PermissionsGuard,
    switchToHttp: () => ({ getRequest: () => ({ auth }) }),
  } as unknown as ExecutionContext;
}

function createAuth(permissions: string[]): AuthContext {
  return {
    userId: '3f0c6a52-7b1e-4c0a-9d55-2f6d1f0a9b11',
    email: 'person@example.test',
    roleCodes: [],
    permissions: new Set(permissions),
    mustChangePassword: false,
    employeeId: undefined,
    departmentId: undefined,
  };
}

describe('PermissionsGuard', () => {
  const guard = new PermissionsGuard(new Reflector());

  it('allows an endpoint that declares no permissions', () => {
    expect(guard.canActivate(createContext(undefined, createAuth([])))).toBe(true);
    expect(guard.canActivate(createContext([], createAuth([])))).toBe(true);
  });

  it('allows a caller who holds every required permission', () => {
    const context = createContext(
      ['users.read', 'roles.read'],
      createAuth(['roles.read', 'users.read', 'departments.read']),
    );

    expect(guard.canActivate(context)).toBe(true);
  });

  it('refuses a caller who holds only some of the required permissions', () => {
    const context = createContext(['users.read', 'roles.read'], createAuth(['users.read']));

    expect(() => guard.canActivate(context)).toThrow('You do not have permission to do this');
  });

  it('refuses a caller with no permissions', () => {
    expect(() => guard.canActivate(createContext(['users.read'], createAuth([])))).toThrow(
      'You do not have permission to do this',
    );
  });

  it('refuses when no authenticated caller is attached to the request', () => {
    expect(() => guard.canActivate(createContext(['users.read'], undefined))).toThrow(
      'You do not have permission to do this',
    );
    expect(() =>
      guard.canActivate(createContext(undefined, undefined, ['employees.read'])),
    ).toThrow('You do not have permission to do this');
  });

  describe('with any-of permissions', () => {
    const anyOf = ['employees.read', 'employees.read.department'];

    it.each([['employees.read'], ['employees.read.department']])(
      'allows a caller holding only %s',
      (held) => {
        expect(guard.canActivate(createContext(undefined, createAuth([held]), anyOf))).toBe(true);
      },
    );

    it('refuses a caller holding none of them', () => {
      expect(() =>
        guard.canActivate(createContext(undefined, createAuth(['users.read']), anyOf)),
      ).toThrow('You do not have permission to do this');
    });

    it('still requires every all-of permission alongside', () => {
      const context = (held: string[]): ExecutionContext =>
        createContext(['users.read'], createAuth(held), anyOf);

      expect(guard.canActivate(context(['users.read', 'employees.read']))).toBe(true);
      expect(() => guard.canActivate(context(['employees.read']))).toThrow(
        'You do not have permission to do this',
      );
      expect(() => guard.canActivate(context(['users.read']))).toThrow(
        'You do not have permission to do this',
      );
    });

    it('treats an empty any-of list as no requirement', () => {
      expect(guard.canActivate(createContext(undefined, createAuth([]), []))).toBe(true);
    });
  });
});
