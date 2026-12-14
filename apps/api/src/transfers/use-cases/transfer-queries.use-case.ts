import { Injectable, Logger } from '@nestjs/common';
import { forbidden, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { PageResult } from '../../common/pagination';
import { isTransferVisible, resolveTransferScope } from '../transfer-scope';
import { TransferRepository } from '../transfer.repository';
import type { TransferListFilter, TransferRecord } from '../transfer.repository';

@Injectable()
export class TransferQueriesUseCase {
  private readonly logger = new Logger(TransferQueriesUseCase.name);

  constructor(private readonly transfers: TransferRepository) {}

  /** The scope is applied by the query on top of the caller's filters. */
  list(auth: AuthContext, filter: TransferListFilter): Promise<PageResult<TransferRecord>> {
    return this.transfers.list(filter, resolveTransferScope(auth));
  }

  /** Transfers the caller sends or receives. */
  mine(auth: AuthContext, filter: TransferListFilter): Promise<PageResult<TransferRecord>> {
    if (auth.employeeId === undefined) {
      throw forbidden();
    }
    return this.transfers.list(filter, { kind: 'own', employeeId: auth.employeeId });
  }

  /** Out-of-scope transfers are reported as not found, and the attempt is logged (T93). */
  async getById(auth: AuthContext, id: string, origin: RequestOrigin): Promise<TransferRecord> {
    const scope = resolveTransferScope(auth);
    const transfer = await this.transfers.findById(id);
    if (transfer === null) {
      throw notFound('Transfer not found');
    }
    if (!isTransferVisible(scope, transfer)) {
      this.logger.warn({
        event: 'authz.denied',
        traceId: origin.traceId,
        status: 404,
        code: 'NOT_FOUND',
        entityType: 'transfer',
        entityId: id,
        actorId: auth.userId,
      });
      throw notFound('Transfer not found');
    }
    return transfer;
  }
}
