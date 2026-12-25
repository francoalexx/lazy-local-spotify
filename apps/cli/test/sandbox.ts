import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { blobKey } from '@lazylocal/contracts';
import { afterAll, beforeAll, beforeEach, vi } from 'vitest';
import { send } from '../src/send.ts';
import { makePicture } from './media.ts';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

// A fresh, empty source folder and config folder for each test of the file that imports this.
// Every path has a space, a % and non-Latin letters in it.
const root = mkdtempSync(path.join(tmpdir(), 'lazylocal 100%d \u97f3\u697d '));
export const wide = path.join(root, 'wide.png');
export const small = path.join(root, 'small.png');
afterAll(() => rmSync(root, { recursive: true, force: true }));
beforeAll(() => {
  makePicture(wide, '1000x500');
  makePicture(small, '100x60');
});

let count = 0;
export let folder: string;
export let home: string;
export let config: string;
beforeEach(() => {
  const base = path.join(root, String(++count));
  folder = path.join(base, 'M\u00fasica \u0416');
  home = path.join(base, 'home');
  config = path.join(home, 'config.json');
  mkdirSync(folder, { recursive: true });
});

export const at = (...parts: string[]): string => path.join(folder, ...parts);
export const store = (...parts: string[]): string => path.join(home, 'store', ...parts);
/** Sends the folder. Give `lines` to collect what it reports. */
export const run = (lines: string[] = []) => send(folder, config, (line) => lines.push(line));
export const blob = (track: { sha256: string } | undefined): string =>
  store(blobKey(track?.sha256 ?? 'no track'));

/** Every file under a folder, with its time and content: equal snapshots mean that nothing was written. */
export function snapshot(of: string) {
  return readdirSync(of, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort()
    .map((file) => [file, statSync(file).mtimeMs, readFileSync(file, 'base64')]);
}
