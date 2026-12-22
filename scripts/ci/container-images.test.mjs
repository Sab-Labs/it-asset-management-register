import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  dockerfileImageReferences,
  imageReferences,
  isDockerfile,
  isPinnedByDigest,
  planImageScan,
} from './container-images.mjs';

const DIGEST = 'a'.repeat(64);
const PINNED = `postgres@sha256:${DIGEST}`;

describe('imageReferences', () => {
  it('reads image lines from a compose file and a workflow', () => {
    const compose = [
      'services:',
      '  postgres:',
      '    # postgres:18.7-alpine, pinned by digest',
      `    image: ${PINNED}`,
      '  clamav:',
      `    image: 'clamav/clamav@sha256:${'b'.repeat(64)}'`,
    ].join('\n');
    assert.deepEqual(imageReferences(compose), [PINNED, `clamav/clamav@sha256:${'b'.repeat(64)}`]);
  });

  it('reads double-quoted values and ignores trailing comments', () => {
    assert.deepEqual(imageReferences(`      image: "${PINNED}" # v18`), [PINNED]);
  });

  it('ignores commented-out lines and keys that merely end in "image"', () => {
    const text = [`# image: nginx:latest`, `    base_image: nginx:latest`, `    imageTag: x`].join(
      '\n',
    );
    assert.deepEqual(imageReferences(text), []);
  });

  it('returns nothing for text without images', () => {
    assert.deepEqual(imageReferences(''), []);
  });
});

describe('isDockerfile', () => {
  it('recognises Dockerfile names, with a path, a suffix or a prefix', () => {
    assert.equal(isDockerfile('Dockerfile'), true);
    assert.equal(isDockerfile('apps/api/Dockerfile'), true);
    assert.equal(isDockerfile('apps\\web\\Dockerfile'), true);
    assert.equal(isDockerfile('Dockerfile.dev'), true);
    assert.equal(isDockerfile('api.Dockerfile'), true);
  });

  it('treats YAML files as YAML', () => {
    assert.equal(isDockerfile('docker-compose.yml'), false);
    assert.equal(isDockerfile('.github/workflows/ci.yml'), false);
    assert.equal(isDockerfile('Dockerfiles/readme.md'), false);
  });
});

describe('dockerfileImageReferences', () => {
  it('reads base images, with or without a platform flag and a stage name', () => {
    const dockerfile = [
      '# syntax is not an image',
      `FROM ${PINNED} AS base`,
      `from --platform=linux/amd64 node@sha256:${'b'.repeat(64)} as tools`,
    ].join('\n');
    assert.deepEqual(dockerfileImageReferences(dockerfile), [
      PINNED,
      `node@sha256:${'b'.repeat(64)}`,
    ]);
  });

  it('skips earlier build stages, scratch and commented-out lines', () => {
    const dockerfile = [
      `FROM ${PINNED} AS base`,
      'FROM base AS build',
      'FROM BUILD AS runtime',
      'FROM scratch',
      '# FROM nginx:latest',
    ].join('\r\n');
    assert.deepEqual(dockerfileImageReferences(dockerfile), [PINNED]);
  });

  it('keeps a reference that names a stage only declared later', () => {
    const dockerfile = ['FROM runtime AS build', `FROM ${PINNED} AS runtime`].join('\n');
    assert.deepEqual(dockerfileImageReferences(dockerfile), ['runtime', PINNED]);
  });

  it('returns nothing for text without FROM lines', () => {
    assert.deepEqual(dockerfileImageReferences('RUN echo FROM nginx'), []);
  });
});

describe('isPinnedByDigest', () => {
  it('accepts a full sha256 digest, with or without a tag', () => {
    assert.equal(isPinnedByDigest(PINNED), true);
    assert.equal(isPinnedByDigest(`postgres:18.7-alpine@sha256:${DIGEST}`), true);
  });

  it('rejects tags, short digests and upper-case digests', () => {
    assert.equal(isPinnedByDigest('postgres:18.7-alpine'), false);
    assert.equal(isPinnedByDigest('postgres'), false);
    assert.equal(isPinnedByDigest(`postgres@sha256:${'a'.repeat(63)}`), false);
    assert.equal(isPinnedByDigest(`postgres@sha256:${'A'.repeat(64)}`), false);
  });
});

describe('planImageScan', () => {
  it('lists each pinned image once, in first-seen order', () => {
    const plan = planImageScan([
      {
        file: 'docker-compose.yml',
        text: `image: ${PINNED}\nimage: clamav/clamav@sha256:${'b'.repeat(64)}`,
      },
      { file: '.github/workflows/ci.yml', text: `        image: ${PINNED}` },
    ]);
    assert.deepEqual(plan, {
      images: [PINNED, `clamav/clamav@sha256:${'b'.repeat(64)}`],
      problems: [],
    });
  });

  it('reports every unpinned image with its file, so the scan fails closed', () => {
    const plan = planImageScan([
      { file: 'docker-compose.yml', text: `image: ${PINNED}\nimage: nginx:latest` },
      { file: '.github/workflows/ci.yml', text: 'image: redis:7' },
    ]);
    assert.deepEqual(plan.problems, [
      'docker-compose.yml: nginx:latest is not pinned by digest',
      '.github/workflows/ci.yml: redis:7 is not pinned by digest',
    ]);
  });

  it('reads Dockerfiles by their FROM lines and fails on an unpinned base image', () => {
    const plan = planImageScan([
      { file: 'docker-compose.yml', text: `image: ${PINNED}` },
      { file: 'apps/api/Dockerfile', text: `FROM ${PINNED} AS base\nFROM base AS runtime` },
      { file: 'apps/web/Dockerfile', text: 'FROM node:24-alpine AS base' },
    ]);
    assert.deepEqual(plan, {
      images: [PINNED],
      problems: ['apps/web/Dockerfile: node:24-alpine is not pinned by digest'],
    });
  });

  it('treats finding no image at all as a problem rather than a clean scan', () => {
    const plan = planImageScan([{ file: 'docker-compose.yml', text: 'services: {}' }]);
    assert.deepEqual(plan, { images: [], problems: ['No container image found to scan'] });
  });
});
