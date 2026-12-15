import { auditLogWhere } from './audit-log.repository';
import type { AuditLogFilter } from './audit-log.repository';

const NONE: AuditLogFilter = {
  dateFrom: undefined,
  dateTo: undefined,
  actor: undefined,
  action: undefined,
  entityType: undefined,
  entityId: undefined,
  outcome: undefined,
};

describe('auditLogWhere (AUD-U01, AUD-U02)', () => {
  it('adds no condition when no filter is given', () => {
    expect(auditLogWhere(NONE)).toEqual({});
  });

  it('builds each filter, the action by prefix and the actor case-insensitively', () => {
    expect(
      auditLogWhere({
        ...NONE,
        actor: 'Admin@',
        action: 'asset.',
        entityType: 'asset',
        entityId: 'A-1',
        outcome: 'FAILURE',
      }),
    ).toEqual({
      actor: { email: { contains: 'Admin@', mode: 'insensitive' } },
      action: { startsWith: 'asset.' },
      entityType: 'asset',
      entityId: 'A-1',
      outcome: 'FAILURE',
    });
  });

  it('covers whole UTC days, the end day included', () => {
    expect(auditLogWhere({ ...NONE, dateFrom: '2026-01-10' })).toEqual({
      createdAt: { gte: new Date('2026-01-10T00:00:00Z') },
    });
    expect(auditLogWhere({ ...NONE, dateTo: '2026-01-10' })).toEqual({
      createdAt: { lt: new Date('2026-01-11T00:00:00Z') },
    });
    expect(auditLogWhere({ ...NONE, dateFrom: '2026-01-31', dateTo: '2026-02-01' })).toEqual({
      createdAt: { gte: new Date('2026-01-31T00:00:00Z'), lt: new Date('2026-02-02T00:00:00Z') },
    });
  });
});
