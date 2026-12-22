import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ImageGallery } from './image-gallery';

afterEach(() => {
  cleanup();
});

const IMAGES = [
  { key: 'i-1', src: '/api/v1/a/i-1/view', alt: 'Front.png', caption: 'Front.png' },
  { key: 'i-2', src: '/api/v1/a/i-2/view', alt: 'Back.jpg', caption: 'Back.jpg' },
];

describe('ImageGallery', () => {
  it('shows each image with its alternative text and caption', () => {
    render(<ImageGallery label="Asset images" images={IMAGES} />);

    const gallery = screen.getByRole('list', { name: 'Asset images' });
    expect(within(gallery).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('img', { name: 'Front.png' }).getAttribute('src')).toBe(
      '/api/v1/a/i-1/view',
    );
    expect(screen.getByText('Back.jpg')).toBeTruthy();
  });

  it('opens the full image in a new tab, without giving it the page', () => {
    render(<ImageGallery label="Asset images" images={IMAGES} />);

    const link = screen.getByRole('link', { name: 'Open Front.png full size' });
    expect(link.getAttribute('href')).toBe('/api/v1/a/i-1/view');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('renders nothing without images', () => {
    const { container } = render(<ImageGallery label="Asset images" images={[]} />);

    expect(container.innerHTML).toBe('');
  });
});
