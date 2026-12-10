import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { RecordStatusPanel } from './status-panel';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/locations',
}));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.open = false;
  };
});

beforeEach(() => {
  router.push.mockReset();
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('RecordStatusPanel', () => {
  function confirm(label: string): void {
    fireEvent.click(screen.getByRole('button', { name: label }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    fireEvent.click(within(dialog).getByRole('button', { name: label, hidden: true }));
  }

  it('deactivates after confirmation', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(
      <RecordStatusPanel
        apiPath="/departments/d1"
        recordLabel="Finance"
        isActive
        expectedUpdatedAt="t"
        deactivateNote="Note"
      />,
    );
    confirm('Deactivate');
    expect(await screen.findByText('Deactivated.')).toBeTruthy();
    expect(calls[0]).toEqual({
      url: '/api/v1/departments/d1/status',
      method: 'PATCH',
      body: { isActive: false, expectedUpdatedAt: 't' },
    });
  });

  it('explains why deactivation was refused', async () => {
    mockFetchSequence({ status: 409, body: apiError('DEPARTMENT_HAS_EMPLOYEES') });
    render(
      <RecordStatusPanel
        apiPath="/departments/d1"
        recordLabel="Finance"
        isActive
        expectedUpdatedAt="t"
        deactivateNote="Note"
      />,
    );
    confirm('Deactivate');
    expect((await screen.findByRole('alert')).textContent).toMatch(/DEPARTMENT_HAS_EMPLOYEES/);
  });

  it('activates an inactive record', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: {} });
    render(
      <RecordStatusPanel
        apiPath="/locations/l1"
        recordLabel="HQ"
        isActive={false}
        expectedUpdatedAt="t"
        deactivateNote="Note"
      />,
    );
    confirm('Activate');
    expect(await screen.findByText('Activated.')).toBeTruthy();
    expect(calls[0]?.body).toEqual({ isActive: true, expectedUpdatedAt: 't' });
  });
});
