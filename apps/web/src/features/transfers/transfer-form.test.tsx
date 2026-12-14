import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { TransferForm } from './transfer-form';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/assets/a-1',
}));

const OPTIONS = {
  employee: [{ value: 'e-2', label: 'Synthetic Two (E-2)' }],
  department: [{ value: 'd-2', label: 'HR' }],
  location: [{ value: 'l-2', label: 'Branch' }],
};

function renderForm(kinds: readonly ('employee' | 'department' | 'location')[]) {
  return render(<TransferForm assetId="a-1" kinds={kinds} options={OPTIONS} today="2026-12-14" />);
}

beforeEach(() => {
  router.push.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('TransferForm (TRF-F01)', () => {
  it('sends an employee transfer and opens the new record', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: { id: 't-9' } });
    renderForm(['employee', 'location']);

    fireEvent.change(screen.getByLabelText('Receiving employee'), { target: { value: 'e-2' } });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: ' New starter ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/transfers',
      method: 'POST',
      body: {
        assetId: 'a-1',
        kind: 'employee',
        toEmployeeId: 'e-2',
        transferDate: '2026-12-14',
        reason: 'New starter',
      },
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/transfers/t-9'));
  });

  it('switches the target field with the kind and sends only that target', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: { id: 't-9' } });
    renderForm(['employee', 'location']);

    fireEvent.change(screen.getByLabelText('Receiving employee'), { target: { value: 'e-2' } });
    fireEvent.change(screen.getByLabelText('Transfer'), { target: { value: 'location' } });
    expect(screen.queryByLabelText('Receiving employee')).toBeNull();
    fireEvent.change(screen.getByLabelText('New location'), { target: { value: 'l-2' } });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Office move' } });
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({
      assetId: 'a-1',
      kind: 'location',
      toLocationId: 'l-2',
      transferDate: '2026-12-14',
      reason: 'Office move',
    });
  });

  it('offers only the kinds it is given', () => {
    renderForm(['department', 'location']);

    const kinds = Array.from(
      (screen.getByLabelText('Transfer') as HTMLSelectElement).options,
      (option) => option.value,
    );
    expect(kinds).toEqual(['department', 'location']);
    expect(screen.getByLabelText('New department')).toBeDefined();
  });

  it('requires a target and a reason before sending', () => {
    const { calls } = mockFetchSequence({ status: 201, body: { id: 't-9' } });
    renderForm(['employee']);

    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));

    expect(screen.getByText('Choose an employee.')).toBeDefined();
    expect(screen.getByText('Enter a reason.')).toBeDefined();
    expect(calls).toHaveLength(0);
  });
});

describe('TransferForm errors (TRF-F02)', () => {
  it.each([
    ['TRANSFER_PENDING', /already has a transfer waiting/i],
    ['SELF_TRANSFER', /cannot transfer an asset to yourself/i],
    ['TRANSFER_FOLLOWS_HOLDER', /belongs to its holder's department/i],
  ])('shows %s', async (code, message) => {
    mockFetchSequence({ status: code === 'SELF_TRANSFER' ? 403 : 409, body: apiError(code) });
    renderForm(['employee']);

    fireEvent.change(screen.getByLabelText('Receiving employee'), { target: { value: 'e-2' } });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Synthetic' } });
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));

    expect(await screen.findByText(message)).toBeDefined();
    expect(router.push).not.toHaveBeenCalled();
  });
});
