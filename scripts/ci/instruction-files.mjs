// Pure rules for the instruction-file approval check (SECURITY.md section 6).
// Kept free of I/O so every branch is unit-tested; check-instruction-files.mjs does the I/O.

/**
 * Paths that steer an AI agent, decide who approves such changes, or run this check.
 * SECURITY.md section 6 lists instruction files, agent settings, hooks, skills, tool allow-lists
 * and MCP configuration; CODEOWNERS and this check's own files are added so the guard
 * cannot be removed or re-pointed without the same approval.
 */
const INSTRUCTION_PATTERNS = [
  /(^|\/)CLAUDE(\.local)?\.md$/,
  /(^|\/)AGENTS\.md$/,
  /(^|\/)GEMINI\.md$/,
  /(^|\/)\.claude\//,
  /(^|\/)\.codex\//,
  /(^|\/)\.cursor\//,
  /(^|\/)\.cursorrules$/,
  /(^|\/)\.mcp\.json$/,
  /^\.github\/copilot-instructions\.md$/,
  /^\.github\/(instructions|prompts|agents)\//,
  /^(\.github\/|docs\/)?CODEOWNERS$/,
  /^\.github\/workflows\/instruction-files\.yml$/,
  /^scripts\/ci\//,
];

export function isInstructionFile(path) {
  return INSTRUCTION_PATTERNS.some((pattern) => pattern.test(path));
}

/** Changed paths that are instruction files, counting both sides of a rename. */
export function changedInstructionFiles(files) {
  const paths = new Set();
  for (const file of files) {
    for (const path of [file.filename, file.previous_filename]) {
      if (typeof path === 'string' && isInstructionFile(path)) paths.add(path);
    }
  }
  return [...paths].sort();
}

function escapeRegExp(text) {
  return text.replace(/[.+^${}()|[\]\\]/g, '\\$&');
}

/** Converts one CODEOWNERS path pattern (gitignore-style) to a regular expression. */
export function codeownersPatternToRegExp(pattern) {
  let body = pattern;
  const anchored = body.startsWith('/') || body.slice(0, -1).includes('/');
  if (body.startsWith('/')) body = body.slice(1);
  if (body.endsWith('/')) body += '**';
  const source = body
    .split(/(\*\*\/|\/\*\*|\*\*|\*|\?)/)
    .map((part) => {
      if (part === '**/') return '(?:.*/)?';
      if (part === '/**') return '/.*';
      if (part === '**') return '.*';
      if (part === '*') return '[^/]*';
      if (part === '?') return '[^/]';
      return escapeRegExp(part);
    })
    .join('');
  // A pattern naming a directory also owns everything beneath it.
  return new RegExp(`^${anchored ? '' : '(?:.*/)?'}${source}(?:/.*)?$`);
}

/** Parses CODEOWNERS into ordered rules; comments and blank lines are ignored. */
export function parseCodeowners(text) {
  const rules = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/(^|\s)#.*$/, '').trim();
    if (line === '') continue;
    const [pattern, ...owners] = line.split(/\s+/);
    rules.push({ pattern: codeownersPatternToRegExp(pattern), owners });
  }
  return rules;
}

/** As on GitHub, the last matching rule decides the owners; a rule with no owners clears them. */
export function ownersFor(rules, path) {
  let owners = [];
  for (const rule of rules) {
    if (rule.pattern.test(path)) owners = rule.owners;
  }
  return owners;
}

/**
 * Users whose latest decisive review approves the given head commit.
 * Comments do not change a decision; an approval of an older commit does not count.
 */
export function approversAtHead(reviews, headSha) {
  const latest = new Map();
  for (const review of reviews) {
    const login = review.user?.login?.toLowerCase();
    if (login === undefined || review.state === 'COMMENTED' || review.state === 'PENDING') continue;
    latest.set(login, review);
  }
  const approvers = new Set();
  for (const [login, review] of latest) {
    if (review.state === 'APPROVED' && review.commit_id === headSha) approvers.add(login);
  }
  return approvers;
}

/**
 * Decides the check. Fails closed: no CODEOWNERS, a file with no owner, or owners given
 * only as teams (which a read-only token cannot expand) all fail.
 */
export function evaluate({ changed, codeowners, reviews, headSha, author }) {
  if (changed.length === 0) return { ok: true, problems: [] };
  if (codeowners === undefined) {
    return {
      ok: false,
      problems: ['No CODEOWNERS file on the base branch, so no one can approve these files.'],
    };
  }
  const rules = parseCodeowners(codeowners);
  const approvers = approversAtHead(reviews, headSha);
  const authorLogin = author?.toLowerCase();
  const problems = [];
  for (const path of changed) {
    const owners = ownersFor(rules, path);
    const users = owners
      .filter((owner) => owner.startsWith('@') && !owner.includes('/'))
      .map((owner) => owner.slice(1).toLowerCase());
    if (users.length === 0) {
      problems.push(`${path}: no individual code owner is listed for this path.`);
      continue;
    }
    const approved = users.some((user) => user !== authorLogin && approvers.has(user));
    if (!approved) {
      problems.push(
        `${path}: needs an approval of the current head from one of ${users
          .map((user) => `@${user}`)
          .join(', ')} (the author does not count).`,
      );
    }
  }
  return { ok: problems.length === 0, problems };
}
