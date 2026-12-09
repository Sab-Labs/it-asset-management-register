import { assertSafeAuditMetadata } from './audit.service';

describe('assertSafeAuditMetadata', () => {
  it('accepts ordinary descriptive fields', () => {
    expect(() => {
      assertSafeAuditMetadata({ reason: 'locked', roleCodes: ['employee'], attempts: 5 });
    }).not.toThrow();
  });

  it.each(['password', 'newPassword', 'passwordHash', 'refreshToken', 'jwtSecret', 'Cookie'])(
    'rejects credential-like key %s',
    (key) => {
      expect(() => {
        assertSafeAuditMetadata({ [key]: 'x' });
      }).toThrow(`Audit metadata key "${key}" is not allowed`);
    },
  );
});
