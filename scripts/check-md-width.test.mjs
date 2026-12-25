// Test table for scripts/check-md-width.mjs. Run: node --test scripts/check-md-width.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LIMIT, tooWide } from './check-md-width.mjs';

const script = fileURLToPath(new URL('./check-md-width.mjs', import.meta.url));

const fits = 'x'.repeat(LIMIT);
const wide = 'x'.repeat(LIMIT + 1);
const lineNumbers = (text) => tooWide(text).map(({ line }) => line);

// [name, text, the line numbers that are too wide]
const CASES = [
  ['a line at the limit passes', fits, []],
  ['a line one over the limit fails', `short\n${wide}\nshort`, [2]],
  ['every wide line is reported', `${wide}\n${fits}\n${wide}`, [1, 3]],
  ['width is counted in characters, not bytes', '→'.repeat(LIMIT), []],
  ['a character outside the basic plane counts once', '🎵'.repeat(LIMIT), []],
  ['a CRLF line ending is not counted', `${fits}\r\n${fits}\r\n`, []],
  ['a table row may be wide', `| a | ${wide} |`, []],
  ['an indented table row may be wide', `  | a | ${wide} |`, []],
  ['a line that only holds a pipe somewhere is not a table row', `a | ${wide}`, [1]],
  ['a frontmatter line may be wide', `---\ndescription: ${wide}\n---\ntext`, []],
  ['the text after the frontmatter is checked', `---\nname: a\n---\n${wide}`, [4]],
  ['frontmatter that is never closed excuses nothing', `---\n${wide}`, [2]],
  ['a rule further down does not start frontmatter', `text\n---\n${wide}\n---`, [3]],
  ['a line in a fenced code block may be wide', `\`\`\`text\n${wide}\n\`\`\`\ntext`, []],
  ['the text after the code block is checked', `\`\`\`\ncode\n\`\`\`\n${wide}`, [4]],
  ['a tilde fence works too', `~~~\n${wide}\n~~~\n${wide}`, [4]],
  ['a fence inside a list item works', `- item\n  \`\`\`sh\n  ${wide}\n  \`\`\`\n${wide}`, [5]],
  [
    'a shorter fence does not close a longer one',
    `\`\`\`\`\n\`\`\`\n${wide}\n\`\`\`\`\n${wide}`,
    [5],
  ],
  [
    'a fence of the other kind does not close the block',
    `\`\`\`\n~~~\n${wide}\n\`\`\`\n${wide}`,
    [5],
  ],
  ['a wide quote line fails', `> ${wide}`, [1]],
  ['a wide list item fails', `- ${wide}`, [1]],
];

describe('tooWide', () => {
  for (const [name, text, expected] of CASES) {
    test(name, () => {
      assert.deepEqual(lineNumbers(text), expected);
    });
  }

  test('it reports the width it counted', () => {
    assert.deepEqual(tooWide(wide), [{ line: 1, width: LIMIT + 1 }]);
  });
});

describe('the command', () => {
  function runOn(text) {
    const directory = mkdtempSync(join(tmpdir(), 'md-width-'));
    try {
      const file = join(directory, 'note.md');
      writeFileSync(file, text);
      return spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }

  test('a file with a wide line: exit 1, and the line is named', () => {
    const { status, stderr } = runOn(`fine\n${wide}\n`);
    assert.equal(status, 1);
    assert.match(stderr, /note\.md:2: 121 characters, the limit is 120/);
  });

  test('a file that fits: exit 0', () => {
    const { status, stderr } = runOn(`fine\n${fits}\n`);
    assert.equal(status, 0, stderr);
  });
});
