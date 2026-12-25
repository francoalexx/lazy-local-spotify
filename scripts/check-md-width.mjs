// Checks that Markdown is wrapped at 120 columns. Biome does not look at Markdown, so `pnpm lint` runs this too.
// Run: node scripts/check-md-width.mjs [file ...]
// With no file it checks every Markdown file that git tracks or would add (so new files count, ignored ones do not).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LIMIT = 120;

// Copied from another project. It keeps the wrapping it came with, so it can be compared with its source.
const KEPT_AS_COPIED = ['.claude/skills/ecc-change-impact/SKILL.md'];

const root = fileURLToPath(new URL('..', import.meta.url));

/**
 * The lines of one Markdown text that are wider than the limit, as `{ line, width }`.
 * A line that cannot be wrapped is left out: a table row, a frontmatter line, a line in a fenced code block.
 * Width is counted in characters, not bytes.
 */
export function tooWide(text) {
  const lines = text.replaceAll('\r\n', '\n').split('\n');
  // Frontmatter counts only when it starts on the first line and is closed.
  const frontmatterEnd = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  const found = [];
  let fence = null;

  lines.forEach((line, index) => {
    if (index <= frontmatterEnd) return;

    const marker = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
    if (fence) {
      const closes =
        marker &&
        marker[1][0] === fence[0] &&
        marker[1].length >= fence.length &&
        !marker[2].trim();
      if (closes) fence = null;
      return;
    }
    if (marker) {
      fence = marker[1];
      return;
    }
    if (line.trimStart().startsWith('|')) return;

    const width = [...line].length;
    if (width > LIMIT) found.push({ line: index + 1, width });
  });
  return found;
}

function markdownFiles() {
  const listed = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '*.md'],
    { cwd: root, encoding: 'utf8' },
  );
  return (
    listed
      .split('\0')
      .filter((path) => path && !KEPT_AS_COPIED.includes(path))
      // A file that is deleted but not yet committed is still listed.
      .filter((path) => existsSync(join(root, path)))
  );
}

function main(args) {
  const files = args.length ? args : markdownFiles();
  let wide = 0;
  for (const file of files) {
    const path = args.length ? resolve(file) : join(root, file);
    for (const { line, width } of tooWide(readFileSync(path, 'utf8'))) {
      console.error(
        `${file}:${line}: ${width} characters, the limit is ${LIMIT}. Wrap it by hand.`,
      );
      wide += 1;
    }
  }
  if (wide) {
    process.exitCode = 1;
  } else {
    console.log(`${files.length} Markdown files are wrapped at ${LIMIT} columns.`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
