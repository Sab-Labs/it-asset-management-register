import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { licence, LICENCE_ID, seat } from '@/testing/licences';
import { router } from '@/testing/page-harness';
import { AssignSeatForm } from './assign-seat-form';
import { LicenceStatusAction, ReleaseSeatButton } from './licence-actions';

vi.mock('next/navigation', async () => (await import('@/testing/page-harness')).navigation);

const employees = [{ value: seat.employee.id, label: 'Holder Person (E-2)' }];
/** The dialog's own buttons stay hidden in the test DOM until it opens. */
const click = (name: string): boolean =>
  fireEvent.click(screen.getByRole('button', { name, hidden: true }));

beforeEach(() => {
  router.refresh.mockReset();
  // jsdom has no dialog methods.
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.open = false;
  };
});

afterEach(() => {
  cleanup();
});

describe('AssignSeatForm', () => {
  it('assigns the chosen employee, then refreshes and clears the choice', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: seat });
    render(<AssignSeatForm licenceId={LICENCE_ID} employees={employees} />);

    click('Assign seat');
    expect(screen.getByText('Choose an employee.')).toBeTruthy();
    const select = screen.getByLabelText<HTMLSelectElement>('Employee');
    fireEvent.change(select, { target: { value: seat.employee.id } });
    click('Assign seat');

    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(calls).toEqual([
      {
        url: `/api/v1/software-licenses/${LICENCE_ID}/seats`,
        method: 'POST',
        body: { employeeId: seat.employee.id },
      },
    ]);
    expect(select.value).toBe('');
  });

  it('shows why the API refused', async () => {
    mockFetchSequence({ status: 409, body: apiError('NO_SEATS_FREE') });
    render(<AssignSeatForm licenceId={LICENCE_ID} employees={employees} />);

    fireEvent.change(screen.getByLabelText('Employee'), { target: { value: seat.employee.id } });
    click('Assign seat');

    expect(await screen.findByText(/every seat on this licence is in use/i)).toBeTruthy();
  });

  it('says so when there is nobody to assign', () => {
    render(<AssignSeatForm licenceId={LICENCE_ID} employees={[]} />);
    expect(screen.getByText(/no active employees/i)).toBeTruthy();
  });
});

describe('ReleaseSeatButton', () => {
  it('names the holder, asks first, then releases the seat', async () => {
    const { calls } = mockFetchSequence({ status: 200, body: seat });
    render(<ReleaseSeatButton licenceId={LICENCE_ID} seat={seat} />);

    expect(screen.getByText(/Holder Person will no longer hold a seat/)).toBeTruthy();
    click('Release seat');

    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(calls[0]).toMatchObject({
      url: `/api/v1/software-licenses/${LICENCE_ID}/seats/${seat.id}/release`,
      method: 'POST',
    });
  });
});

describe('LicenceStatusAction', () => {
  it.each([
    [false, 'Close this licence', true],
    [true, 'Reopen this licence', false],
  ])('when closed is %s, offers the other status', async (isClosed, button, sent) => {
    const { calls } = mockFetchSequence({ status: 200, body: licence });
    render(<LicenceStatusAction licence={{ ...licence, isClosed }} />);

    click(button);

    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(calls[0]).toEqual({
      url: `/api/v1/software-licenses/${LICENCE_ID}/status`,
      method: 'PATCH',
      body: { isClosed: sent, expectedUpdatedAt: licence.updatedAt },
    });
  });
});
