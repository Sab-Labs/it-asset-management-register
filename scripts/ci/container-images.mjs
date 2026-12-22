// Lists the container images that the compose files, workflows and Dockerfiles use, for the
// Trivy image scan (H-07). Every image must be pinned by digest (SECURITY.md section 8): an
// unpinned image, or finding no image at all, is a problem, so the scan fails closed instead of
// passing on nothing. No dependencies.

const IMAGE_LINE = /^\s*(?:-\s*)?image:\s*['"]?([^\s'"#]+)['"]?\s*(?:#.*)?$/;
const FROM_LINE = /^\s*FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?\s*$/i;
const DIGEST = /@sha256:[0-9a-f]{64}$/;
const DOCKERFILE_NAME = /(?:^|[\\/])(?:Dockerfile(?:\.[^\\/]+)?|[^\\/]+\.Dockerfile)$/;

export function isDockerfile(file) {
  return DOCKERFILE_NAME.test(file);
}

/**
 * Base images in a Dockerfile, in order. A FROM that names an earlier build stage, or
 * `scratch`, pulls nothing and is skipped; anything else must be a real, pinned image.
 */
export function dockerfileImageReferences(text) {
  const images = [];
  const stages = new Set(['scratch']);
  for (const line of text.split(/\r?\n/)) {
    const match = FROM_LINE.exec(line);
    if (match === null) {
      continue;
    }
    const [, reference, stage] = match;
    if (!stages.has(reference.toLowerCase())) {
      images.push(reference);
    }
    if (stage !== undefined) {
      stages.add(stage.toLowerCase());
    }
  }
  return images;
}

/** Image references in a YAML text, in order. Commented-out lines are skipped. */
export function imageReferences(text) {
  const images = [];
  for (const line of text.split(/\r?\n/)) {
    const match = IMAGE_LINE.exec(line);
    if (match !== null) {
      images.push(match[1]);
    }
  }
  return images;
}

export function isPinnedByDigest(image) {
  return DIGEST.test(image);
}

/** @param {{ file: string, text: string }[]} sources */
export function planImageScan(sources) {
  const images = [];
  const problems = [];
  for (const { file, text } of sources) {
    const references = isDockerfile(file) ? dockerfileImageReferences(text) : imageReferences(text);
    for (const image of references) {
      if (!isPinnedByDigest(image)) {
        problems.push(`${file}: ${image} is not pinned by digest`);
      } else if (!images.includes(image)) {
        images.push(image);
      }
    }
  }
  if (images.length === 0 && problems.length === 0) {
    problems.push('No container image found to scan');
  }
  return { images, problems };
}
