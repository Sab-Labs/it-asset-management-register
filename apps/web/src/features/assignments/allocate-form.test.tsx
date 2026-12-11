import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { AllocateForm } from './allocate-form';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/assets/a-1',
}));

const EMPLOYEES = [
  { value: 'e-1', label: 'Synthetic One (E-1)' },
  { value: 'e-2', label: 'Synthetic Two (E-2)' },
];

function renderForm() {
  return render(<AllocateForm assetId="a-1" employees={EMPLOYEES} today="2026-12-11" />);
}

beforeEach(() => {
  router.push.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('AllocateForm (ALC-F01)', () => {
  it('sends the allocation and opens the new record', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: { id: 'as-9' } });
    renderForm();

    fireEvent.change(screen.getByLabelText('Employee'), { target: { value: 'e-2' } });
    fireEvent.change(screen.getByLabelText('Condition'), { target: { value: 'fair' } });
    fireEvent.change(screen.getByLabelText('Remarks'), { target: { value: ' With charger ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Allocate' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/assignments',
      method: 'POST',
      body: {
        assetId: 'a-1',
        employeeId: 'e-2',
        allocatedOn: '2026-12-11',
        condition: 'fair',
        remarks: 'With charger',
      },
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/assignments/as-9'));
  });

  it('leaves out empty remarks', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: { id: 'as-9' } });
    renderForm();

    fireEvent.change(screen.getByLabelText('Employee'), { target: { value: 'e-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Allocate' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).not.toHaveProperty('remarks');
    expect(calls[0]?.body).toMatchObject({ condition: 'good' });
  });

  it('asks for an employee before sending anything', () => {
    const { calls } = mockFetchSequence();
    renderForm();

    fireEvent.submit(screen.getByRole('form', { name: 'Allocate asset' }));

    expect(screen.getByText('Choose an employee.')).toBeDefined();
    expect(calls).toHaveLength(0);
  });

  it('shows the API refusal in plain words', async () => {
    mockFetchSequence({ status: 409, body: apiError('ASSET_NOT_AVAILABLE') });
    renderForm();

    fireEvent.change(screen.getByLabelText('Employee'), { target: { value: 'e-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Allocate' }));

    expect(await screen.findByText(/no longer available/i)).toBeDefined();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('says so when there is nobody to allocate to', () => {
    render(<AllocateForm assetId="a-1" employees={[]} today="2026-12-11" />);
    expect(screen.getByText(/no active employees/i)).toBeDefined();
  });
});
