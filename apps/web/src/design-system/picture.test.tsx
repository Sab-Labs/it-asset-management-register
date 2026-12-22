import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Picture } from './picture';

afterEach(() => {
  cleanup();
});

describe('Picture', () => {
  it('shows the photo when there is one', () => {
    render(<Picture src="/api/v1/photo" alt="Photo of Test laptop" icon="laptop" />);

    expect(screen.getByRole('img', { name: 'Photo of Test laptop' }).getAttribute('src')).toContain(
      '/api/v1/photo',
    );
  });

  it('shows the icon without a photo, hidden from assistive technology', () => {
    const { container } = render(<Picture alt="Photo of Test laptop" icon="laptop" size="lg" />);

    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('falls back to the icon when the photo cannot be loaded', () => {
    const { container } = render(<Picture src="/api/v1/photo" alt="Photo" icon="monitor" />);

    fireEvent.error(screen.getByRole('img', { name: 'Photo' }));

    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('tries again when the photo changes', () => {
    const { rerender } = render(<Picture src="/api/v1/one" alt="Photo" icon="monitor" />);
    fireEvent.error(screen.getByRole('img', { name: 'Photo' }));

    rerender(<Picture src="/api/v1/two" alt="Photo" icon="monitor" />);

    expect(screen.getByRole('img', { name: 'Photo' }).getAttribute('src')).toContain('/api/v1/two');
  });
});
