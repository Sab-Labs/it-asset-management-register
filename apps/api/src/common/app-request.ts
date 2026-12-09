import { isIP } from 'node:net';
import type { Request } from 'express';

/** The authenticated caller, loaded fresh from the database on every request. */
export interface AuthContext {
  readonly userId: string;
  readonly email: string;
  readonly roleCodes: readonly string[];
  readonly permissions: ReadonlySet<string>;
  readonly mustChangePassword: boolean;
  readonly employeeId: string | undefined;
  readonly departmentId: string | undefined;
}

export interface AppRequest extends Request {
  traceId?: string;
  auth?: AuthContext;
}

/** Where a request came from, for audit rows and logs. Never contains credentials. */
export interface RequestOrigin {
  readonly traceId: string | undefined;
  readonly ipAddress: string | undefined;
  readonly userAgent: string | undefined;
}

const MAX_USER_AGENT_LENGTH = 256;

export function getRequestOrigin(request: AppRequest): RequestOrigin {
  const ipAddress = request.ip;
  const userAgent = request.headers['user-agent'];
  return {
    traceId: request.traceId,
    // The column is a PostgreSQL inet; anything that is not an IP is dropped, not stored.
    ipAddress: ipAddress !== undefined && isIP(ipAddress) !== 0 ? ipAddress : undefined,
    userAgent: userAgent?.slice(0, MAX_USER_AGENT_LENGTH),
  };
}
