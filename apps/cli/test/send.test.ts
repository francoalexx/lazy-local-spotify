import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  truncateSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { blobKey, isPackId, ManifestSchema, manifestKey } from '@lazylocal/contracts';
import { beforeEach, describe, expect, test } from 'vitest';
import { makeAudio } from './media.ts';
import { at, blob, config, folder, home, run, snapshot, store, wide } from './sandbox.ts';

describe('sending again', () => {
  beforeEach(() => {
    makeAudio(at('b.wav'), { tone: 300, tags: { title: 'Same', artist: 'A' } });
    makeAudio(at('disc 1', 'a.flac'), {
      tone: 500,
      tags: { title: 'Same', artist: 'A' },
      art: wide,
    });
  });

  test('nothing changed: no file is written, also when the cache is gone', async () => {
    const source = snapshot(folder);
    const first = await run();
    expect(first).toMatchObject({ converted: 2, changed: true, manifest: { revision: 1 } });
    const { manifest } = first;
    expect(isPackId(manifest.packId)).toBe(true);
    expect(manifest.title).toBe('M\u00fasica \u0416');
    expect(manifest.tracks.map((track) => track.filename)).toEqual([
      'A - Same.mp3',
      'A - Same (2).mp3',
    ]);
    const written = readFileSync(store(manifestKey(manifest.packId)), 'utf8');
    expect(ManifestSchema.parse(JSON.parse(written))).toEqual(manifest);

    // Only the plan's keys.
    expect(
      readdirSync(store(), { recursive: true })
        .map((key) => String(key).replaceAll('\\', '/'))
        .sort(),
    ).toEqual(
      [
        ...['blobs', 'packs', `packs/${manifest.packId}`, manifestKey(manifest.packId)],
        ...manifest.tracks.map((track) => blobKey(track.sha256)),
      ].sort(),
    );

    const everything = snapshot(home);
    expect(await run()).toMatchObject({ converted: 0, changed: false, manifest });
    expect(snapshot(home)).toEqual(everything);

    rmSync(path.join(home, 'cache'), { recursive: true });
    const inStore = snapshot(store());
    expect(await run()).toMatchObject({ converted: 0, changed: false, manifest });
    expect(snapshot(store())).toEqual(inStore);
    expect(snapshot(folder)).toEqual(source);
  });

  test('converting again gives the same bytes', async () => {
    const { manifest } = await run();
    rmSync(home, { recursive: true });
    const again = await run();
    expect(again.converted).toBe(2);
    expect(again.manifest.tracks).toEqual(manifest.tracks);
  });

  test('the manifest follows the folder, names stay, and blobs stay', async () => {
    const before = (await run()).manifest;
    makeAudio(at('a.wav'), { tone: 700, tags: { title: 'same', artist: 'a' } });
    const added = await run();
    expect(added).toMatchObject({ converted: 1, manifest: { packId: before.packId, revision: 2 } });
    expect(added.manifest.tracks.map((track) => track.filename)).toEqual([
      'a - same (3).mp3',
      ...before.tracks.map((track) => track.filename),
    ]);

    rmSync(at('b.wav'));
    const removed = await run();
    expect(removed).toMatchObject({ converted: 0, manifest: { revision: 3 } });
    expect(removed.manifest.tracks.map((track) => track.filename)).toEqual([
      'a - same (3).mp3',
      'A - Same (2).mp3',
    ]);
    expect(statSync(blob(before.tracks[0])).isFile()).toBe(true);
  });

  test('a new title is written without a new revision', async () => {
    const { manifest } = await run();
    const settings = JSON.parse(readFileSync(config, 'utf8'));
    settings.packs[0].title = 'Road trip';
    writeFileSync(config, JSON.stringify(settings));
    const again = await run();
    expect(again.manifest).toMatchObject({
      title: 'Road trip',
      revision: 1,
      tracks: manifest.tracks,
    });
  });

  test('a damaged cached file or a missing blob is replaced', async () => {
    const { manifest } = await run();
    const [first, second] = manifest.tracks;
    const cached = path.join(home, 'cache', `${first?.sha256}.mp3`);
    truncateSync(cached, 1000);
    rmSync(blob(second));
    expect(await run()).toMatchObject({ converted: 0, changed: false });
    expect(readFileSync(cached)).toEqual(readFileSync(blob(first)));
    expect(statSync(blob(second)).size).toBe(second?.sizeBytes);
  });

  test('an empty folder is an error and changes nothing', async () => {
    await run();
    const before = snapshot(home);
    renameSync(at('disc 1'), at('.hidden'));
    rmSync(at('b.wav'));
    await expect(run()).rejects.toThrow(/Nothing was changed/);
    expect(snapshot(home)).toEqual(before);
  });

  test('every bad file is named, the pack is untouched, and good conversions are kept', async () => {
    await run();
    const before = snapshot(store());
    makeAudio(at('good.wav'), { tone: 800 });
    makeAudio(at('cut.flac'), { tone: 900, seconds: 3 });
    truncateSync(at('cut.flac'), Math.floor(statSync(at('cut.flac')).size / 2));
    makeAudio(at('cut.wav'), { tone: 900, seconds: 3 });
    truncateSync(at('cut.wav'), Math.floor(statSync(at('cut.wav')).size / 2));
    writeFileSync(at('text.mp3'), 'not audio');
    writeFileSync(at('disc 1', 'empty.m4a'), '');
    await expect(run()).rejects.toThrow(
      /^4 failed.*\n\ncut\.flac: .*\n\ncut\.wav: .*\n\ndisc 1\/empty\.m4a: .*\n\ntext\.mp3: /s,
    );
    expect(snapshot(store())).toEqual(before);

    for (const bad of ['cut.flac', 'cut.wav', 'text.mp3', 'disc 1/empty.m4a']) rmSync(at(bad));
    expect(await run()).toMatchObject({ converted: 0, changed: true });
  });
});

test('a good file with a gap in it is not taken for a cut-off one', async () => {
  const gap = "aselect='not(between(t,1,3))'";
  makeAudio(at('gap.m4a'), { seconds: 4, codec: ['-af', gap] });
  expect((await run()).manifest.tracks).toHaveLength(1);
});

test('hidden files, links and other types are skipped', async () => {
  makeAudio(at('B.WAV'), { codec: ['-f', 'wav'] });
  cpSync(at('B.WAV'), at('._x.wav'));
  writeFileSync(at('notes.txt'), 'x');
  const elsewhere = path.join(folder, '..', 'elsewhere');
  makeAudio(path.join(elsewhere, 'c.wav'), { tone: 900 });
  symlinkSync(elsewhere, at('link'), 'junction');
  const { manifest } = await run();
  expect(manifest.tracks.map((track) => track.title)).toEqual(['B']);
});

test('a store inside the folder is refused, also behind a link', async () => {
  makeAudio(at('a.wav'));
  mkdirSync(home);
  symlinkSync(folder, path.join(home, 'link'), 'junction');
  for (const inside of [at('store'), 'link', 'link/not/there yet']) {
    writeFileSync(config, JSON.stringify({ store: inside }));
    await expect(run(), inside).rejects.toThrow(/must be outside the folder/);
  }
  rmSync(config);
  mkdirSync(store(), { recursive: true });
  for (const link of [store('blobs'), store('packs'), path.join(home, 'cache')]) {
    symlinkSync(folder, link, 'junction');
    await expect(run(), link).rejects.toThrow(/must be outside the folder/);
    unlinkSync(link);
  }
  expect(readdirSync(folder)).toEqual(['a.wav']);
});

test('a config folder that is a link into the folder is refused', async () => {
  makeAudio(at('a.wav'));
  symlinkSync(folder, home, 'junction');
  await expect(run()).rejects.toThrow(/must be outside the folder/);
  expect(readdirSync(folder)).toEqual(['a.wav']);
});
