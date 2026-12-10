// CI entry point: lists changed AI instruction files on a pull request and fails unless a
// code owner approved the current head (SECURITY.md section 6). Reads only; no dependencies.
import { changedInstructionFiles, evaluate } from './instruction-files.mjs';

const { GITHUB_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, BASE_SHA, HEAD_SHA, PR_AUTHOR } = process.env;
const API = process.env.GITHUB_API_URL ?? 'https://api.github.com';

for (const [name, value] of Object.entries({
  GITHUB_TOKEN,
  GITHUB_REPOSITORY,
  PR_NUMBER,
  BASE_SHA,
  HEAD_SHA,
})) {
  if (value === undefined || value === '') {
    console.error(`${name} is required.`);
    process.exit(1);
  }
}

async function github(path, accept = 'application/vnd.github+json') {
  const response = await fetch(`${API}/repos/${GITHUB_REPOSITORY}${path}`, {
    headers: {
      accept,
      authorization: `Bearer ${GITHUB_TOKEN}`,
      'x-github-api-version': '2022-11-28',
    },
  });
  return response;
}

async function allPages(path) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const separator = path.includes('?') ? '&' : '?';
    const response = await github(`${path}${separator}per_page=100&page=${page}`);
    if (!response.ok) throw new Error(`GitHub API ${path} answered ${response.status}`);
    const batch = await response.json();
    items.push(...batch);
    if (batch.length < 100) return items;
  }
}

/** CODEOWNERS as it is on the base commit, so a pull request cannot name its own approvers. */
async function baseCodeowners() {
  for (const path of ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS']) {
    const response = await github(
      `/contents/${path}?ref=${BASE_SHA}`,
      'application/vnd.github.raw+json',
    );
    if (response.ok) return response.text();
    if (response.status !== 404) {
      throw new Error(`GitHub API CODEOWNERS answered ${response.status}`);
    }
  }
  return undefined;
}

try {
  const files = await allPages(`/pulls/${PR_NUMBER}/files`);
  const changed = changedInstructionFiles(files);
  if (changed.length === 0) {
    console.log('No AI instruction files changed.');
    process.exit(0);
  }
  console.log('AI instruction files changed in this pull request:');
  for (const path of changed) console.log(`  ${path}`);

  const result = evaluate({
    changed,
    codeowners: await baseCodeowners(),
    reviews: await allPages(`/pulls/${PR_NUMBER}/reviews`),
    headSha: HEAD_SHA,
    author: PR_AUTHOR,
  });
  if (result.ok) {
    console.log('Each file is approved by a code owner at the current head.');
  } else {
    for (const problem of result.problems) console.error(problem);
    process.exitCode = 1;
  }
} catch (error) {
  // Fail closed: if approval cannot be confirmed, the check does not pass.
  console.error(error instanceof Error ? error.message : 'Unexpected failure');
  process.exitCode = 1;
}
