import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AccessDenied } from './access-denied';

afterEach(() => {
  cleanup();
});

describe('AccessDenied', () => {
  it('tells the user they lack access and whom to ask', () => {
    render(<AccessDenied />);

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('You do not have access to this page');
    expect(alert.textContent).toContain('Ask an administrator');
  });
});
