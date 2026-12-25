import { cpSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { makeAudio } from './media.ts';
import { at, blob, home, run, small, snapshot, store, wide } from './sandbox.ts';

test('a blob with the right size and the wrong bytes is replaced', async () => {
  makeAudio(at('a.wav'));
  const file = blob((await run()).manifest.tracks[0]);
  const right = readFileSync(file);
  writeFileSync(file, Buffer.alloc(right.length));
  expect(await run()).toMatchObject({ converted: 0, changed: false });
  expect(readFileSync(file).equals(right)).toBe(true);
});

test('a cache record that belongs to another source is not used', async () => {
  makeAudio(at('a.wav'), { tone: 300 });
  makeAudio(at('b.wav'), { tone: 500 });
  const { manifest } = await run();
  const cache = path.join(home, 'cache');
  const [one = '', two = ''] = readdirSync(cache)
    .filter((name) => name.endsWith('.json'))
    .map((name) => path.join(cache, name));
  const text = readFileSync(one);
  cpSync(two, one);
  writeFileSync(two, text);
  expect(await run()).toMatchObject({ converted: 2, changed: false, manifest });
});

describe('what makes a new MP3', () => {
  const hashes = (sent: Awaited<ReturnType<typeof run>>) =>
    sent.manifest.tracks.map((track) => track.sha256);
  const loseCache = () => rmSync(path.join(home, 'cache'), { recursive: true });

  test('identical sources are one track, or two when their names give different tags', async () => {
    makeAudio(at('tagged.wav'), { tags: { title: 'T', artist: 'A' } });
    cpSync(at('tagged.wav'), at('tagged copy.wav'));
    makeAudio(at('x.wav'), { tone: 700 });
    cpSync(at('x.wav'), at('y.wav'));
    const sent = await run();
    expect(sent.converted).toBe(3);
    expect(sent.manifest.tracks.map((track) => track.title)).toEqual(['T', 'x', 'y']);
    loseCache();
    // The two tagged files both match the one track, so that one is converted again.
    expect(await run()).toMatchObject({ converted: 1, changed: false });
  });

  test('a new name for an untagged file, not for a tagged one', async () => {
    makeAudio(at('tagged.wav'), { tags: { title: 'T', artist: 'A' } });
    makeAudio(at('untagged.wav'), { tone: 700 });
    const [tagged, untagged] = hashes(await run());
    renameSync(at('tagged.wav'), at('a new name.wav'));
    renameSync(at('untagged.wav'), at('Who - What.wav'));
    const sent = await run();
    expect(sent.converted).toBe(1);
    const [who, same] = sent.manifest.tracks;
    expect(who).toMatchObject({ artist: 'Who', title: 'What' });
    expect(who?.sha256).not.toBe(untagged);
    expect(same?.sha256).toBe(tagged);
  });

  test('a new cover.jpg, unless the source has its own art', async () => {
    makeAudio(at('embedded.flac'), { art: wide });
    makeAudio(at('plain.wav'));
    cpSync(small, at('cover.jpg'));
    const [embedded, plain] = hashes(await run());
    cpSync(wide, at('cover.jpg'));
    const sent = await run();
    expect(sent).toMatchObject({ converted: 1, manifest: { revision: 2 } });
    expect(hashes(sent)[0]).toBe(embedded);
    expect(hashes(sent)[1]).not.toBe(plain);
    expect(await run()).toMatchObject({ converted: 0, changed: false });
  });

  test('a lost cache converts again when two sources or two tracks match', async () => {
    for (const [disc, art] of Object.entries({ 'disc 1': small, 'disc 2': wide })) {
      makeAudio(at(disc, 'a.wav'), { tags: { title: 'T', artist: 'A' } });
      cpSync(art, at(disc, 'cover.jpg'));
    }
    const { manifest } = await run();
    expect(manifest.tracks).toHaveLength(2);
    loseCache();
    const before = snapshot(store());
    expect(await run()).toMatchObject({ converted: 2, changed: false });
    expect(snapshot(store())).toEqual(before);

    // One source, two tracks.
    rmSync(at('disc 1'), { recursive: true });
    loseCache();
    const sent = await run();
    expect(sent.converted).toBe(1);
    expect(sent.manifest.tracks).toEqual([manifest.tracks[1]]);
  });
});
