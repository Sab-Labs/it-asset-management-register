'use client';

import Image from 'next/image';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from './cn';
import { Icon } from './icons';
import type { IconName } from './icons';

export interface PictureProps {
  /** A same-origin photo address from the API; leave out to show the icon. */
  readonly src?: string | undefined;
  /** Describes the photo. The icon is decorative and is not announced. */
  readonly alt: string;
  readonly icon: IconName;
  readonly size?: 'sm' | 'lg';
}

/** A photo of a thing, or a drawn icon of its kind when there is no photo or it cannot load. */
export function Picture({ src, alt, icon, size = 'sm' }: PictureProps): ReactNode {
  // The address that failed, not a flag, so a new photo gets its own chance.
  const [failedSrc, setFailedSrc] = useState<string>();
  const pixels = size === 'lg' ? 192 : 40;
  return (
    <span
      className={cn(
        'border-border bg-muted/40 text-muted-foreground flex shrink-0 items-center justify-center overflow-hidden border',
        size === 'lg' ? 'size-48 rounded-xl' : 'size-10 rounded-lg',
      )}
    >
      {src === undefined || src === failedSrc ? (
        <Icon name={icon} size={size === 'lg' ? 'xl' : 'lg'} />
      ) : (
        // Served by the API as uploaded; there is nothing for the optimizer to do.
        <Image
          src={src}
          alt={alt}
          width={pixels}
          height={pixels}
          unoptimized
          onError={() => {
            setFailedSrc(src);
          }}
          className={cn('size-full', size === 'lg' ? 'object-contain' : 'object-cover')}
        />
      )}
    </span>
  );
}

/** A picture with its details beside it, or below it on narrow screens. */
export function MediaRow({
  media,
  children,
}: {
  readonly media: ReactNode;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
      {media}
      <div className="flex min-w-0 flex-1 flex-col gap-4">{children}</div>
    </div>
  );
}
