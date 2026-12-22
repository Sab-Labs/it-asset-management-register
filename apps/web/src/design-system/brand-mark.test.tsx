import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BrandMark } from './icons';
import { LOGO_CORE, LOGO_RING } from './logo-paths';

afterEach(() => {
  cleanup();
});

describe('BrandMark', () => {
  it.each(['md', 'lg'] as const)(
    'shows the YakkaServices symbol when no logo is set (%s)',
    (size) => {
      const { container } = render(<BrandMark size={size} />);

      const outlines = [...container.querySelectorAll('path')].map((path) =>
        path.getAttribute('d'),
      );
      expect(outlines).toEqual([LOGO_RING, LOGO_CORE]);
    },
  );

  it('shows the uploaded logo instead when there is one', () => {
    const { container } = render(<BrandMark logoUrl="/api/v1/settings/logo?v=0123456789abcdef" />);

    expect(screen.getByTestId('organization-logo')).toBeTruthy();
    expect(container.querySelector('path')).toBeNull();
  });
});
