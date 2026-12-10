import { MAX_REPORTING_DEPTH, wouldCreateCycle } from './reporting-chain';

function chain(managers: Record<string, string | null>): (id: string) => Promise<string | null> {
  return (id) => Promise.resolve(managers[id] ?? null);
}

describe('wouldCreateCycle', () => {
  // ceo <- cto <- lead <- dev
  const org = chain({ ceo: null, cto: 'ceo', lead: 'cto', dev: 'lead' });

  it('allows a manager higher up or on another branch', async () => {
    expect(await wouldCreateCycle('dev', 'ceo', org)).toBe(false);
    expect(await wouldCreateCycle('dev', 'outsider', org)).toBe(false);
  });

  it('refuses making someone their own manager', async () => {
    expect(await wouldCreateCycle('dev', 'dev', org)).toBe(true);
  });

  it('refuses making a direct or indirect report the manager', async () => {
    expect(await wouldCreateCycle('cto', 'lead', org)).toBe(true);
    expect(await wouldCreateCycle('ceo', 'dev', org)).toBe(true);
  });

  it('refuses when the existing chain never reaches the top', async () => {
    let calls = 0;
    const endless = (id: string): Promise<string | null> => {
      calls += 1;
      return Promise.resolve(`${id}+`);
    };

    expect(await wouldCreateCycle('someone', 'start', endless)).toBe(true);
    expect(calls).toBe(MAX_REPORTING_DEPTH);
  });
});
