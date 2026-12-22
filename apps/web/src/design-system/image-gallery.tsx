import Image from 'next/image';
import type { ReactNode } from 'react';
import { cn } from './cn';

export interface GalleryImage {
  readonly key: string;
  /** A same-origin image address from the API. */
  readonly src: string;
  readonly alt: string;
  readonly caption: string;
}

const FOCUS = 'outline-none focus-visible:ring-ring/45 focus-visible:ring-[3px]';

/** A grid of square thumbnails; each opens the full image in a new tab. */
export function ImageGallery({
  label,
  images,
}: {
  /** The accessible name of the list. */
  readonly label: string;
  readonly images: readonly GalleryImage[];
}): ReactNode {
  if (images.length === 0) return null;
  return (
    <ul aria-label={label} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {images.map((image) => (
        <li key={image.key} className="min-w-0">
          <a
            href={image.src}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${image.alt} full size`}
            className={cn(
              'border-border bg-muted/40 hover:border-input block aspect-square overflow-hidden rounded-xl border',
              FOCUS,
            )}
          >
            {/* Served by the API as uploaded; there is nothing for the optimizer to do. */}
            <Image
              src={image.src}
              alt={image.alt}
              width={240}
              height={240}
              unoptimized
              className="size-full object-cover"
            />
          </a>
          <p className="text-muted-foreground mt-1.5 truncate text-xs" title={image.caption}>
            {image.caption}
          </p>
        </li>
      ))}
    </ul>
  );
}
