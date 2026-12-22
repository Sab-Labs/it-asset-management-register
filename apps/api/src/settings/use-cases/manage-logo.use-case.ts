import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { FILE_SCANNER } from '../../assets/documents/file-scanner';
import type { FileScanner } from '../../assets/documents/file-scanner';
import { AuditService } from '../../audit/audit.service';
import { AppError, conflict, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import { inspectLogo } from '../logo-rules';
import { OrganizationLogoRepository } from '../organization-logo.repository';
import type { LogoContent, LogoRecord } from '../organization-logo.repository';

const ENTITY_TYPE = 'organization_logo';

function noLogo(): AppError {
  return notFound('No logo is set');
}

function changedElsewhere(): AppError {
  return conflict('STALE_UPDATE', 'The logo was changed by someone else. Reload and try again');
}

/** Public reads: the logo is shown on the sign-in page, before anyone is signed in. */
@Injectable()
export class LogoQueriesUseCase {
  constructor(private readonly logos: OrganizationLogoRepository) {}

  current(): Promise<LogoRecord | null> {
    return this.logos.findCurrent();
  }

  async content(): Promise<LogoContent> {
    const logo = await this.logos.findCurrentContent();
    if (logo === null) throw noLogo();
    return logo;
  }
}

/** Upload, replace and remove; the controller admits only admin.settings.manage (BRAND-1). */
@Injectable()
export class ManageLogoUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logos: OrganizationLogoRepository,
    @Inject(FILE_SCANNER) private readonly scanner: FileScanner,
    private readonly audit: AuditService,
  ) {}

  async upload(auth: AuthContext, bytes: Buffer, origin: RequestOrigin): Promise<LogoRecord> {
    const { contentType } = inspectLogo(bytes);
    const verdict = await this.scanner.scan(bytes);
    if (verdict === 'infected') {
      await this.audit.record(this.prisma, {
        actorId: auth.userId,
        action: 'settings.logo.upload',
        entityType: ENTITY_TYPE,
        outcome: 'FAILURE',
        metadata: { reason: 'FILE_REJECTED' },
        origin,
      });
      throw new AppError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'FILE_REJECTED',
        'The file was rejected by the malware scan.',
      );
    }
    if (verdict !== 'clean') {
      // Unlike a document, a logo is served to everyone at once, so it is never kept unscanned.
      throw new AppError(
        HttpStatus.SERVICE_UNAVAILABLE,
        'SCAN_UNAVAILABLE',
        'The logo could not be scanned for malware. Try again later.',
      );
    }
    return this.prisma.$transaction(
      async (transaction) => {
        const previous = await this.logos.findCurrent(transaction);
        if (previous !== null) {
          const retired = await this.logos.markRemoved(transaction, previous.id, auth.userId);
          if (!retired) throw changedElsewhere();
        }
        const logo = await this.logos.create(transaction, {
          content: bytes,
          contentType,
          sizeBytes: bytes.length,
          sha256: createHash('sha256').update(bytes).digest('hex'),
          uploadedById: auth.userId,
        });
        await this.audit.record(transaction, {
          actorId: auth.userId,
          action: 'settings.logo.upload',
          entityType: ENTITY_TYPE,
          entityId: logo.id,
          outcome: 'SUCCESS',
          metadata: {
            contentType,
            sizeBytes: logo.sizeBytes,
            replacedLogoId: previous?.id ?? null,
          },
          origin,
        });
        return logo;
      },
      // Serializable, so two uploads at once cannot both become the current logo.
      { isolationLevel: 'Serializable' },
    );
  }

  async remove(auth: AuthContext, origin: RequestOrigin): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      const current = await this.logos.findCurrent(transaction);
      if (current === null) throw noLogo();
      if (!(await this.logos.markRemoved(transaction, current.id, auth.userId))) {
        throw changedElsewhere();
      }
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'settings.logo.remove',
        entityType: ENTITY_TYPE,
        entityId: current.id,
        outcome: 'SUCCESS',
        origin,
      });
    });
  }
}
