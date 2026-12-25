import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { beforeAll, expect, test, vi } from 'vitest';
import { convert } from '../src/audio.ts';
import { nameTracks } from '../src/filenames.ts';
import { makeAudio } from './media.ts';
import { at, blob, config, folder, run, small, store, wide } from './sandbox.ts';

// Things that change while a send is running. The spies are the real functions unless a test says otherwise.
vi.mock(import('../src/audio.ts'), async (original) => {
  const actual = await original();
  return { ...actual, convert: vi.fn(actual.convert) };
});
vi.mock(import('../src/filenames.ts'), async (original) => {
  const actual = await original();
  return { ...actual, nameTracks: vi.fn(actual.nameTracks) };
});

let realConvert: typeof convert;
beforeAll(async () => {
  realConvert = (await vi.importActual<typeof import('../src/audio.ts')>('../src/audio.ts'))
    .convert;
});

/** Runs `change` after the source was hashed and before ffmpeg reads it. */
const beforeConverting = (change: () => void) =>
  vi.mocked(convert).mockImplementationOnce(async (...args) => {
    change();
    await realConvert(...args);
  });

test('a source that changes is not cached under its old hash', async () => {
  makeAudio(at('a.wav'), { tone: 300 });
  const old = readFileSync(at('a.wav'));
  const right = blob((await run()).manifest.tracks[0]);
  const expected = readFileSync(right);

  makeAudio(at('b.wav'), { tone: 500 });
  const second = readFileSync(at('b.wav'));
  beforeConverting(() => writeFileSync(at('b.wav'), old));
  await expect(run()).rejects.toThrow(/b\.wav: It changed during the send\. Send again/);
  writeFileSync(at('b.wav'), second);
  const sent = await run();
  expect(sent.converted).toBe(1);
  expect(readFileSync(right)).toEqual(expected);
});

test('a cover image that changes is not cached under its old hash', async () => {
  makeAudio(at('a.wav'));
  cpSync(small, at('cover.jpg'));
  beforeConverting(() => cpSync(wide, at('cover.jpg')));
  await expect(run()).rejects.toThrow(/cover\.jpg beside it changed during the send\. Send again/);
});

const other = { id: 'pk_00000000', title: 'Other', folder: 'other' };

test('a pack or a setting that was saved during the send is kept', async () => {
  makeAudio(at('a.wav'));
  beforeConverting(() => writeFileSync(config, JSON.stringify({ ffmpeg: 'new', packs: [other] })));
  const { manifest } = await run();
  const saved = JSON.parse(readFileSync(config, 'utf8'));
  expect(saved.ffmpeg).toBe('new');
  expect(saved.packs).toEqual([other, expect.objectContaining({ id: manifest.packId })]);
});

test('a folder that another send registered first keeps that id', async () => {
  makeAudio(at('a.wav'));
  const text = JSON.stringify({ packs: [{ ...other, folder }] });
  beforeConverting(() => writeFileSync(config, text));
  await expect(run()).rejects.toThrow(/Another send has just registered .* Send again/);
  expect(readFileSync(config, 'utf8')).toBe(text);
  expect(existsSync(store())).toBe(false);
  expect((await run()).manifest.packId).toBe(other.id);
});

test('a manifest that is not valid is noticed before anything is written', async () => {
  makeAudio(at('a.wav'));
  vi.mocked(nameTracks).mockImplementationOnce((finished) =>
    finished.map((track) => ({ ...track, filename: 'not an MP3 name' })),
  );
  await expect(run()).rejects.toThrow();
  expect([existsSync(store()), existsSync(config)]).toEqual([false, false]);
});
