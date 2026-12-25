// Test table for scripts/check-md-width.mjs. Run: node --test scripts/check-md-width.test.mjs
// Each case is written to a file of its own, and the script runs once over all of them.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check-md-width.mjs', import.meta.url));
const root = fileURLToPath(new URL('..', import.meta.url));

const LIMIT = 120;
const fits = 'x'.repeat(LIMIT);
const wide = 'x'.repeat(LIMIT + 1);
const F = '```';

// [name, text, what the script should report: '<line> wide' or '<line> open']
const CASES = [
  ['a line at the limit passes', fits, []],
  ['a line one over the limit fails', `short\n${wide}\nshort`, ['2 wide']],
  ['every wide line is reported', `${wide}\n${fits}\n${wide}`, ['1 wide', '3 wide']],
  ['width is counted in characters, not bytes', '→'.repeat(LIMIT), []],
  ['a character outside the basic plane counts once', '🎵'.repeat(LIMIT), []],
  ['a tab counts once', `\t${'x'.repeat(LIMIT - 1)}`, []],
  ['a CRLF line ending is not counted', `${fits}\r\n${fits}\r\n`, []],
  ['a byte order mark is not counted', `\uFEFF${fits}`, []],
  ['a wide quote line fails', `> ${wide}`, ['1 wide']],
  ['a wide list item fails', `- ${wide}`, ['1 wide']],

  ['a table row may be wide', `| a | ${wide} |`, []],
  ['an indented table row may be wide', `  | a | ${wide} |`, []],
  ['a quoted table row may be wide', `> | a | ${wide} |`, []],
  ['a row without its outer pipe is not taken for a table row', `a | ${wide}`, ['1 wide']],

  ['a frontmatter line may be wide', `---\ndescription: ${wide}\n---\ntext`, []],
  ['frontmatter after a byte order mark is seen', `\uFEFF---\ndescription: ${wide}\n---`, []],
  ['the text after the frontmatter is checked', `---\nname: a\n---\n${wide}`, ['4 wide']],
  ['frontmatter that is never closed excuses nothing', `---\n${wide}`, ['2 wide']],
  ['a rule further down does not start frontmatter', `text\n---\n${wide}\n---`, ['3 wide']],

  ['a line in a code block may be wide', `${F}text\n${wide}\n${F}\ntext`, []],
  ['the text after the code block is checked', `${F}\ncode\n${F}\n${wide}`, ['4 wide']],
  ['a tilde fence works too', `~~~\n${wide}\n~~~\n${wide}`, ['4 wide']],
  ['a longer fence closes the block', `${F}\n${wide}\n${F}\`\`\n${wide}`, ['4 wide']],
  ['spaces after the closing fence are fine', `${F}\n${wide}\n${F}  \n${wide}`, ['4 wide']],
  ['a fence on a list item line works', `- item\n  ${F}sh\n  ${wide}\n  ${F}\n${wide}`, ['5 wide']],
  ['a fence right after a list marker works', `- ~~~\n  ${wide}\n  ~~~\n${wide}`, ['4 wide']],
  ['a fence after a numbered marker works', `1. ${F}\n   ${wide}\n   ${F}\n${wide}`, ['4 wide']],
  ['a quoted code block works', `> ${F}\n> ${wide}\n> ${F}\n> ${wide}`, ['4 wide']],
  [
    'a shorter fence does not close a longer one',
    `${F}\`\n${F}\n${wide}\n${F}\`\n${wide}`,
    ['5 wide'],
  ],
  ['a fence of the other kind does not close', `${F}\n~~~\n${wide}\n${F}\n${wide}`, ['5 wide']],
  [
    'a fence with text after it does not close',
    `${F}\n${F} no\n${wide}\n${F}\n${wide}`,
    ['5 wide'],
  ],
  ['code in a line of text does not open a block', `${F}js${F} is code\n${wide}`, ['2 wide']],
  ['a tilde fence may have backticks after it', `~~~ \`a\`\n${wide}\n~~~\n${wide}`, ['4 wide']],
  [
    'a quoted block ends where the quote ends',
    `> ${F}\n${wide}\n> ${F}\n> code\n> ${F}`,
    ['2 wide'],
  ],
  ['a quoted block ends at an empty line', `> ${F}\n\n${wide}`, ['3 wide']],
  ['a block in a list item ends where the item ends', `- ${F}\n  code\n${wide}`, ['3 wide']],
  ['an empty line does not end a block in a list item', `- ${F}\n\n  ${wide}\n  ${F}`, []],
  [
    'a block in a nested list works',
    `- a\n  - b\n    ${F}\n    ${wide}\n    ${F}\n${wide}`,
    ['6 wide'],
  ],
  [
    'a quoted fence does not close a block that is not quoted',
    `${F}\n> ${F}\n${wide}\n${F}\n${wide}`,
    ['5 wide'],
  ],
  [
    'a stray carriage return does not stop the check',
    `a\rb\n${F}\n${wide}\rb\n${F}\n${wide}`,
    ['5 wide'],
  ],
  ['a block that is never closed is reported', `text\n${F}\n${wide}`, ['2 open']],
];

const directory = mkdtempSync(join(tmpdir(), 'md-width-'));
after(() => rmSync(directory, { recursive: true, force: true }));

const run = (args, env = process.env) =>
  spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', env });

describe('one file per case', () => {
  const files = CASES.map(([, text], index) => {
    const file = join(directory, `case-${index}.md`);
    writeFileSync(file, text);
    return file;
  });
  const { status, stderr } = run(files);

  const reported = CASES.map(() => []);
  for (const line of stderr.split('\n').filter(Boolean)) {
    const match = line.match(/case-(\d+)\.md:(\d+): (.*)$/);
    assert.ok(match, `a line the test cannot read: ${line}`);
    reported[Number(match[1])].push(
      `${match[2]} ${match[3].includes('characters') ? 'wide' : 'open'}`,
    );
  }

  for (const [index, [name, , expected]] of CASES.entries()) {
    test(name, () => {
      assert.deepEqual(reported[index], expected);
    });
  }

  test('the exit code is 1, and a wide line is named with its width', () => {
    assert.equal(status, 1);
    assert.match(stderr, /case-1\.md:2: 121 characters, the limit is 120/);
  });
});

describe('the command', () => {
  test('files that fit: exit 0', () => {
    const file = join(directory, 'fits.md');
    writeFileSync(file, `fine\n${fits}\n`);
    const { status, stdout, stderr } = run([file]);
    assert.equal(status, 0, stderr);
    assert.match(stdout, /^1 Markdown files are wrapped at 120 columns\./);
  });

  test('with no file named, it checks the repo, which passes', (t) => {
    const { status, stdout, stderr } = run([]);
    assert.equal(status, 0, stderr);
    // A downloaded archive has no git to list the files, and `pnpm check` still has to pass there.
    if (stdout.startsWith('Skipped:')) return t.skip('not a git checkout');
    assert.match(stdout, /^[1-9]\d* Markdown files are wrapped at 120 columns\./);
  });

  test('the copied skill has wide lines, and only naming it checks it', () => {
    // If this fails because the file was rewrapped, take it off the list in the script.
    assert.equal(run(['.claude/skills/ecc-change-impact/SKILL.md']).status, 1);
  });

  describe('where git cannot list the files', () => {
    // A PATH with no git in it. Windows spells the variable `Path`, and a child without one gets the parent's.
    const withoutGit = {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          ([name]) => !['PATH', 'CI'].includes(name.toUpperCase()),
        ),
      ),
      PATH: directory,
    };

    test('it says that it skipped, and exits 0', () => {
      const { status, stdout } = run([], withoutGit);
      assert.equal(status, 0);
      assert.match(stdout, /^Skipped: this is not a git checkout/);
    });

    test('in CI that is an error', () => {
      const { status, stderr } = run([], { ...withoutGit, CI: 'true' });
      assert.equal(status, 1);
      assert.match(stderr, /git could not list the Markdown files/);
    });
  });
});
