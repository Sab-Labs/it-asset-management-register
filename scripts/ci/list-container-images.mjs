// CI entry point (H-07): prints each digest-pinned image used by the given files, one per line,
// for the Trivy image scan. Exits 1, printing nothing to stdout, if any image is unpinned or
// none is found. Usage: node scripts/ci/list-container-images.mjs <file>...
import { readFileSync } from 'node:fs';
import { planImageScan } from './container-images.mjs';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('Name at least one file to read images from.');
  process.exit(1);
}

const plan = planImageScan(files.map((file) => ({ file, text: readFileSync(file, 'utf8') })));
if (plan.problems.length > 0) {
  for (const problem of plan.problems) {
    console.error(problem);
  }
  process.exit(1);
}
console.log(plan.images.join('\n'));
