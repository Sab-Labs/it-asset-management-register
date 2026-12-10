import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  approversAtHead,
  changedInstructionFiles,
  codeownersPatternToRegExp,
  evaluate,
  isInstructionFile,
  ownersFor,
  parseCodeowners,
} from './instruction-files.mjs';

const HEAD = 'head-sha';

function review(login, state, commitId = HEAD) {
  return { user: { login }, state, commit_id: commitId };
}

describe('isInstructionFile', () => {
  it('recognises agent instruction, settings and approval files', () => {
    for (const path of [
      'CLAUDE.md',
      'apps/api/CLAUDE.md',
      'CLAUDE.local.md',
      'AGENTS.md',
      'GEMINI.md',
      '.claude/settings.json',
      '.claude/skills/x/SKILL.md',
      '.codex/config.toml',
      '.cursor/rules/a.mdc',
      '.cursorrules',
      '.mcp.json',
      '.github/copilot-instructions.md',
      '.github/instructions/web.instructions.md',
      '.github/prompts/a.prompt.md',
      '.github/CODEOWNERS',
      'CODEOWNERS',
      'docs/CODEOWNERS',
      '.github/workflows/instruction-files.yml',
      'scripts/ci/instruction-files.mjs',
    ]) {
      assert.equal(isInstructionFile(path), true, path);
    }
  });

  it('ignores ordinary files, including look-alikes', () => {
    for (const path of [
      'README.md',
      'docs/claude-code-usage.md',
      'apps/api/src/claude.ts',
      'NOTCLAUDE.md',
      '.github/workflows/ci.yml',
      'apps/CODEOWNERS.md',
    ]) {
      assert.equal(isInstructionFile(path), false, path);
    }
  });
});

describe('changedInstructionFiles', () => {
  it('counts both sides of a rename, once each, sorted', () => {
    assert.deepEqual(
      changedInstructionFiles([
        { filename: 'docs/agent-notes.md', previous_filename: 'CLAUDE.md' },
        { filename: 'README.md' },
        { filename: '.claude/settings.json' },
        { filename: '.claude/settings.json' },
      ]),
      ['.claude/settings.json', 'CLAUDE.md'],
    );
  });

  it('returns nothing when no instruction file changed', () => {
    assert.deepEqual(changedInstructionFiles([{ filename: 'apps/web/src/a.ts' }]), []);
  });
});

describe('codeownersPatternToRegExp', () => {
  const matches = (pattern, path) => codeownersPatternToRegExp(pattern).test(path);

  it('matches an unanchored name at any depth', () => {
    assert.equal(matches('CLAUDE.md', 'CLAUDE.md'), true);
    assert.equal(matches('CLAUDE.md', 'apps/api/CLAUDE.md'), true);
    assert.equal(matches('CLAUDE.md', 'XCLAUDE.md'), false);
  });

  it('anchors a leading slash or an inner slash to the root', () => {
    assert.equal(matches('/CLAUDE.md', 'apps/CLAUDE.md'), false);
    assert.equal(matches('docs/SECURITY.md', 'docs/SECURITY.md'), true);
    assert.equal(matches('docs/SECURITY.md', 'x/docs/SECURITY.md'), false);
  });

  it('gives a directory everything beneath it', () => {
    assert.equal(matches('.claude/', '.claude/skills/a/SKILL.md'), true);
    assert.equal(matches('/.github', '.github/workflows/ci.yml'), true);
  });

  it('handles single and double stars and question marks', () => {
    assert.equal(matches('*.md', 'docs/a.md'), true);
    assert.equal(matches('/docs/*.md', 'docs/sub/a.md'), false);
    assert.equal(matches('/docs/**/*.md', 'docs/sub/deep/a.md'), true);
    assert.equal(matches('/scripts/**', 'scripts/ci/a.mjs'), true);
    assert.equal(matches('**/AGENTS.md', 'a/b/AGENTS.md'), true);
    assert.equal(matches('/file?.md', 'file1.md'), true);
    assert.equal(matches('/file?.md', 'file12.md'), false);
  });

  it('treats regular-expression characters literally', () => {
    assert.equal(matches('/a+b.md', 'a+b.md'), true);
    assert.equal(matches('/a+b.md', 'aab.md'), false);
  });
});

describe('parseCodeowners and ownersFor', () => {
  const rules = parseCodeowners(
    [
      '# Owners',
      '',
      '*            @everyone',
      'CLAUDE.md    @lead @security   # inline comment',
      '/.claude/    @security',
      '/docs/open.md',
    ].join('\r\n'),
  );

  it('lets the last matching rule win', () => {
    assert.deepEqual(ownersFor(rules, 'CLAUDE.md'), ['@lead', '@security']);
    assert.deepEqual(ownersFor(rules, '.claude/settings.json'), ['@security']);
    assert.deepEqual(ownersFor(rules, 'README.md'), ['@everyone']);
  });

  it('clears owners for a rule without owners', () => {
    assert.deepEqual(ownersFor(rules, 'docs/open.md'), []);
  });

  it('returns no owners when nothing matches', () => {
    assert.deepEqual(ownersFor(parseCodeowners('/docs/ @a'), 'CLAUDE.md'), []);
  });
});

describe('approversAtHead', () => {
  it('counts an approval of the current head', () => {
    assert.deepEqual([...approversAtHead([review('Lead', 'APPROVED')], HEAD)], ['lead']);
  });

  it('ignores an approval of an older commit', () => {
    assert.equal(approversAtHead([review('lead', 'APPROVED', 'old')], HEAD).size, 0);
  });

  it('lets a later change request or dismissal withdraw an approval', () => {
    assert.equal(
      approversAtHead([review('lead', 'APPROVED'), review('lead', 'CHANGES_REQUESTED')], HEAD).size,
      0,
    );
    assert.equal(
      approversAtHead([review('lead', 'APPROVED'), review('lead', 'DISMISSED')], HEAD).size,
      0,
    );
  });

  it('does not let a later comment or pending review withdraw an approval', () => {
    assert.equal(
      approversAtHead(
        [review('lead', 'APPROVED'), review('lead', 'COMMENTED'), review('lead', 'PENDING')],
        HEAD,
      ).size,
      1,
    );
  });

  it('skips reviews from deleted accounts', () => {
    assert.equal(
      approversAtHead([{ user: null, state: 'APPROVED', commit_id: HEAD }], HEAD).size,
      0,
    );
  });
});

describe('evaluate', () => {
  const codeowners = 'CLAUDE.md @lead @security\n/.claude/ @org/security-team\n/docs/x.md\n';

  it('passes when no instruction file changed, even without CODEOWNERS', () => {
    assert.deepEqual(evaluate({ changed: [], codeowners: undefined, reviews: [], headSha: HEAD }), {
      ok: true,
      problems: [],
    });
  });

  it('fails closed without CODEOWNERS on the base branch', () => {
    const result = evaluate({
      changed: ['CLAUDE.md'],
      codeowners: undefined,
      reviews: [],
      headSha: HEAD,
    });
    assert.equal(result.ok, false);
    assert.match(result.problems[0], /No CODEOWNERS/);
  });

  it('passes when an owner approved the current head', () => {
    const result = evaluate({
      changed: ['CLAUDE.md'],
      codeowners,
      reviews: [review('security', 'APPROVED')],
      headSha: HEAD,
      author: 'intern',
    });
    assert.deepEqual(result, { ok: true, problems: [] });
  });

  it('fails without an owner approval and names the owners', () => {
    const result = evaluate({
      changed: ['CLAUDE.md'],
      codeowners,
      reviews: [review('someone-else', 'APPROVED')],
      headSha: HEAD,
      author: 'intern',
    });
    assert.equal(result.ok, false);
    assert.match(result.problems[0], /CLAUDE\.md: .*@lead, @security/);
  });

  it('does not count the author as an approver', () => {
    const result = evaluate({
      changed: ['CLAUDE.md'],
      codeowners,
      reviews: [review('Lead', 'APPROVED')],
      headSha: HEAD,
      author: 'lead',
    });
    assert.equal(result.ok, false);
  });

  it('fails a path owned only by a team, which the token cannot expand', () => {
    const result = evaluate({
      changed: ['.claude/settings.json'],
      codeowners,
      reviews: [review('security', 'APPROVED')],
      headSha: HEAD,
    });
    assert.equal(result.ok, false);
    assert.match(result.problems[0], /no individual code owner/);
  });

  it('fails a path with no owner and reports every failing file', () => {
    const result = evaluate({
      changed: ['AGENTS.md', 'CLAUDE.md'],
      codeowners,
      reviews: [],
      headSha: HEAD,
    });
    assert.equal(result.problems.length, 2);
  });
});
