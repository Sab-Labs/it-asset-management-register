import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetchSequence } from '@/testing/fetch-mock';
import { ReportProblemForm } from './report-problem-form';

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/my-assets',
}));

beforeEach(() => {
  router.refresh.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('ReportProblemForm (MNR-F01)', () => {
  it('reports a problem for the asset on its page', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: {} });
    render(<ReportProblemForm assetId="a-1" />);

    expect(screen.queryByLabelText('Asset')).toBeNull();
    fireEvent.change(screen.getByLabelText('What is wrong?'), {
      target: { value: ' Screen flickers ' },
    });
    fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'high' } });
    fireEvent.click(screen.getByRole('button', { name: 'Report problem' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/api/v1/maintenance-requests',
      method: 'POST',
      body: { assetId: 'a-1', issueDescription: 'Screen flickers', priority: 'high' },
    });
    expect(await screen.findByText('Problem reported. IT Support will pick it up.')).toBeTruthy();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('asks for an asset and a description before sending', () => {
    const { calls } = mockFetchSequence();
    render(<ReportProblemForm assets={[{ value: 'a-2', label: 'AST-1 · Laptop' }]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Report problem' }));

    expect(screen.getByText('Choose an asset.')).toBeTruthy();
    expect(screen.getByText('Describe the problem.')).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it('sends the chosen asset with the default priority', async () => {
    const { calls } = mockFetchSequence({ status: 201, body: {} });
    render(<ReportProblemForm assets={[{ value: 'a-2', label: 'AST-1 · Laptop' }]} />);

    fireEvent.change(screen.getByLabelText('Asset'), { target: { value: 'a-2' } });
    fireEvent.change(screen.getByLabelText('What is wrong?'), { target: { value: 'No power' } });
    fireEvent.click(screen.getByRole('button', { name: 'Report problem' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({
      assetId: 'a-2',
      issueDescription: 'No power',
      priority: 'medium',
    });
  });

  it('ignores a priority outside the list', () => {
    render(<ReportProblemForm assetId="a-1" />);
    const select = screen.getByLabelText('Priority');
    fireEvent.change(select, { target: { value: 'urgent' } });
    expect(select instanceof HTMLSelectElement ? select.value : '').toBe('medium');
  });

  it('shows the server refusal for a duplicate request', async () => {
    mockFetchSequence({ status: 409, body: apiError('MAINTENANCE_OPEN') });
    render(<ReportProblemForm assetId="a-1" />);

    fireEvent.change(screen.getByLabelText('What is wrong?'), { target: { value: 'Broken' } });
    fireEvent.click(screen.getByRole('button', { name: 'Report problem' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
