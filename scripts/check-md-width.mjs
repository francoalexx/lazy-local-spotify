// Checks that Markdown is wrapped at 120 columns. Biome does not look at Markdown, so `pnpm lint` runs this too.
// Run: node scripts/check-md-width.mjs [file ...]
// With no file it checks every Markdown file that git tracks or would add (so new files count, ignored ones do not).
//
// A line that cannot be wrapped may be wider: a table row, a frontmatter line, a line in a fenced code block.
// This is not a Markdown parser. What it takes those three to be:
// - a table row starts with a pipe, so write tables with their outer pipes;
// - frontmatter starts with `---` on the first line and ends at the next `---` line;
// - a code block opens with three or more backticks or tildes, alone or after quote marks or one list marker. It
//   closes with a fence of the same kind that is at least as long, or where what it sits in ends: at a line with
//   fewer quote marks, or with less indentation than the block has. An indented code block is not one.
// A code block that is never closed is reported, because nothing after it would be checked.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LIMIT = 120;

// Copied from another project. It keeps the wrapping it came with, so it can be compared with its source.
const KEPT_AS_COPIED = ['.claude/skills/ecc-change-impact/SKILL.md'];

const root = fileURLToPath(new URL('..', import.meta.url));

// A line in three parts: its quote marks, its indentation, and the rest.
// The `s` flag: a stray carriage return in a line is part of the line.
const PARTS = /^((?:[ \t]*>[ ]?)*)([ \t]*)(.*)$/s;
const LIST_MARKER = /^(?:[-*+]|\d+[.)])[ \t]+/;
const FENCE = /^(`{3,}|~{3,})(.*)$/s;

/** What is wrong in one Markdown text, as `{ line, problem }`. */
function problemsIn(text) {
  const lines = text
    .replace(/^\uFEFF/, '')
    .replaceAll('\r\n', '\n')
    .split('\n');
  const frontmatterEnd = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  const problems = [];
  let fence = null;

  lines.forEach((line, index) => {
    if (index <= frontmatterEnd) return;

    const [, quoteMarks, indentation, rest] = line.match(PARTS);
    const depth = quoteMarks.split('>').length - 1;
    const indent = indentation.length;

    if (fence) {
      const inside = depth >= fence.depth && (rest === '' || indent >= fence.indent);
      if (inside) {
        const closing = rest.match(FENCE);
        if (
          closing &&
          depth === fence.depth &&
          closing[1][0] === fence.marker[0] &&
          closing[1].length >= fence.marker.length &&
          !closing[2].trim()
        ) {
          fence = null;
        }
        return;
      }
      // The quote or the list item that held the block has ended, and the block with it.
      fence = null;
    }

    const listMarker = rest.match(LIST_MARKER)?.[0] ?? '';
    const opening = rest.slice(listMarker.length).match(FENCE);
    // After a backtick fence, a backtick means that the line is text with code in it, not a fence.
    if (opening && !(opening[1][0] === '`' && opening[2].includes('`'))) {
      fence = { marker: opening[1], line: index + 1, depth, indent: indent + listMarker.length };
      return;
    }
    if (rest.startsWith('|')) return;

    const width = [...line].length;
    if (width > LIMIT) {
      problems.push({
        line: index + 1,
        problem: `${width} characters, the limit is ${LIMIT}. Wrap it by hand.`,
      });
    }
  });

  if (fence) {
    problems.push({
      line: fence.line,
      problem: 'this code block is never closed, so the lines after it were not checked.',
    });
  }
  return problems;
}

/** The Markdown files that git tracks or would add, or `null` when git cannot say. */
function markdownFiles() {
  let listed;
  try {
    listed = execFileSync(
      'git',
      ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '*.md'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
  } catch {
    return null;
  }
  return (
    listed
      .split('\0')
      .filter((path) => path && !KEPT_AS_COPIED.includes(path))
      // A file that is deleted but not yet committed is still listed.
      .filter((path) => existsSync(join(root, path)))
  );
}

const named = process.argv.slice(2);
const files = named.length ? named : markdownFiles();

if (files === null) {
  // Outside a git checkout (a downloaded archive, say) there is no list of files to go by.
  if (process.env.CI) {
    console.error('git could not list the Markdown files, so their width was not checked.');
    process.exitCode = 1;
  } else {
    console.log('Skipped: this is not a git checkout, so the Markdown width was not checked.');
  }
} else {
  let found = 0;
  for (const file of files) {
    const path = named.length ? resolve(file) : join(root, file);
    for (const { line, problem } of problemsIn(readFileSync(path, 'utf8'))) {
      console.error(`${file}:${line}: ${problem}`);
      found += 1;
    }
  }
  if (found) {
    process.exitCode = 1;
  } else {
    console.log(`${files.length} Markdown files are wrapped at ${LIMIT} columns.`);
  }
}
