import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ErrorPage from './error';

afterEach(() => {
  cleanup();
});

describe('signed-in error page', () => {
  it('shows the reference id but never the error message', () => {
    const error = Object.assign(new Error('SELECT secret FROM table'), { digest: 'ref-123' });

    render(<ErrorPage error={error} reset={vi.fn()} />);

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('This page could not be loaded');
    expect(alert.textContent).toContain('Reference: ref-123.');
    expect(alert.textContent).not.toContain('SELECT');
  });

  it('leaves out the reference when there is none', () => {
    render(<ErrorPage error={new Error('boom')} reset={vi.fn()} />);

    expect(screen.getByRole('alert').textContent).not.toContain('Reference');
  });

  it('tries again on request', () => {
    const reset = vi.fn();
    render(<ErrorPage error={new Error('boom')} reset={reset} />);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(reset).toHaveBeenCalledTimes(1);
  });
});
