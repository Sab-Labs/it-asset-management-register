import { describe, expect, it } from 'vitest';
import { settingOptions } from './setting-options';

describe('settingOptions', () => {
  it('lists every currency and time zone the runtime knows, and UTC', () => {
    const { currencies, timeZones } = settingOptions({ currency: 'USD', timeZone: 'UTC' });

    expect(currencies).toEqual(Intl.supportedValuesOf('currency'));
    expect(timeZones).toEqual(expect.arrayContaining(Intl.supportedValuesOf('timeZone')));
    expect(timeZones.filter((zone) => zone === 'UTC')).toHaveLength(1);
  });

  it('keeps a stored value the runtime does not list, without repeating listed ones', () => {
    const { currencies, timeZones } = settingOptions({ currency: 'ZZZ', timeZone: 'Test/Zone' });

    expect(currencies[0]).toBe('ZZZ');
    expect(timeZones[0]).toBe('Test/Zone');
    expect(new Set(currencies).size).toBe(currencies.length);
    expect(new Set(timeZones).size).toBe(timeZones.length);
  });
});
