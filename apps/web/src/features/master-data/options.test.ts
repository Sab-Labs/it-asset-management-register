import { beforeEach, describe, expect, it, vi } from 'vitest';
import { serverGet } from '@/lib/server-api';
import {
  departmentOptions,
  employeeOptions,
  locationOptions,
  userOptions,
  withCurrent,
} from './options';

vi.mock('@/lib/server-api', () => ({ serverGet: vi.fn() }));

const serverGetMock = vi.mocked(serverGet);

function page(items: readonly unknown[]) {
  return {
    ok: true as const,
    data: { items, page: 1, pageSize: 100, totalItems: items.length, totalPages: 1 },
  };
}

beforeEach(() => {
  serverGetMock.mockReset();
});

describe('withCurrent', () => {
  const options = [{ value: 'a', label: 'A' }];

  it('keeps the list when there is no current link', () => {
    expect(withCurrent(options, null)).toBe(options);
    expect(withCurrent(options, undefined)).toBe(options);
  });

  it('keeps the list when the current link is already offered', () => {
    expect(withCurrent(options, { id: 'a', name: 'A' })).toBe(options);
  });

  it('adds an inactive current link so saving does not clear it', () => {
    expect(withCurrent(options, { id: 'b', name: 'Old' })).toEqual([
      { value: 'b', label: 'Old (inactive)' },
      { value: 'a', label: 'A' },
    ]);
  });
});

describe('option loaders', () => {
  it('ask only for active records, up to the page limit', async () => {
    serverGetMock.mockResolvedValue(page([{ id: 'd1', name: 'Finance', code: 'FIN' }]));
    await expect(departmentOptions()).resolves.toEqual([{ value: 'd1', label: 'Finance (FIN)' }]);
    expect(serverGetMock).toHaveBeenCalledWith(
      '/departments?isActive=true&pageSize=100&sortBy=name',
    );
  });

  it('label locations, users and employees', async () => {
    serverGetMock.mockResolvedValueOnce(page([{ id: 'l1', name: 'HQ', code: 'HQ' }]));
    await expect(locationOptions()).resolves.toEqual([{ value: 'l1', label: 'HQ (HQ)' }]);
    serverGetMock.mockResolvedValueOnce(page([{ id: 'u1', email: 'a@example.test' }]));
    await expect(userOptions()).resolves.toEqual([{ value: 'u1', label: 'a@example.test' }]);
    serverGetMock.mockResolvedValueOnce(
      page([
        { id: 'e1', fullName: 'Asha', employeeCode: 'E1' },
        { id: 'e2', fullName: 'Ravi', employeeCode: 'E2' },
      ]),
    );
    await expect(employeeOptions('e1')).resolves.toEqual([{ value: 'e2', label: 'Ravi (E2)' }]);
  });

  it('offer nothing when the API refuses', async () => {
    serverGetMock.mockResolvedValue({ ok: false, error: new Error('forbidden') } as never);
    await expect(userOptions()).resolves.toEqual([]);
  });
});
