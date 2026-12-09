import { Injectable } from '@nestjs/common';
import { unauthenticated } from '../../common/app-error';
import type { AuthContext } from '../../common/app-request';
import type { PageResult } from '../../common/pagination';
import { PrismaService } from '../../database/prisma.service';
import { loadUserOrFail } from '../user-rules';
import { UserRepository } from '../user.repository';
import type { UserListFilter, UserRecord } from '../user.repository';

/** Read-only user lookups. Who may call them is decided by the endpoint's permission. */
@Injectable()
export class UserQueriesUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UserRepository,
  ) {}

  list(filter: UserListFilter): Promise<PageResult<UserRecord>> {
    return this.users.list(filter);
  }

  getById(userId: string): Promise<UserRecord> {
    return loadUserOrFail(this.users, this.prisma, userId);
  }

  /** The caller's own record: always allowed, and never anyone else's. */
  async getOwnProfile(auth: AuthContext): Promise<UserRecord> {
    const user = await this.users.findById(auth.userId);
    if (user === null) {
      throw unauthenticated();
    }
    return user;
  }
}
