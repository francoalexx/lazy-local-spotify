import { copyFile, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  BITRATE_KBPS,
  blobKey,
  ID3_VERSION,
  type Manifest,
  ManifestSchema,
  manifestKey,
  PIPELINE_VERSION,
} from '@lazylocal/contracts';
import { convert, probe, requireTools } from './audio.ts';
import { cachedMp3, type Finished, recall, remember, restore } from './cache.ts';
import { loadConfig, newPack, saveConfig } from './config.ts';
import { nameTracks } from './filenames.ts';
import { isMissing, mapLimit, messageOf, sha256File, writeAtomic } from './files.ts';
import { scan } from './scan.ts';
import { chooseTags } from './tags.ts';

// Half the cores and never more than four, so the computer stays usable.
const CONCURRENCY = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));

export interface SendResult {
  manifest: Manifest;
  manifestFile: string;
  /** How many sources ffmpeg had to work on. */
  converted: number;
  /** False when the manifest was already right and was left alone. */
  changed: boolean;
}

function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative.split(path.sep)[0] !== '..' && !path.isAbsolute(relative);
}

async function readManifest(file: string): Promise<Manifest | undefined> {
  try {
    return ManifestSchema.parse(JSON.parse(await readFile(file, 'utf8')));
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw new Error(`Cannot read the pack's manifest ${file}: ${messageOf(error)}`);
  }
}

async function hasSize(file: string, size: number): Promise<boolean> {
  try {
    return (await stat(file)).size === size;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

/** Makes the pack in the local folder store match `folderArgument`. Never writes in that folder. */
export async function send(
  folderArgument: string,
  configFile: string,
  log: (line: string) => void,
): Promise<SendResult> {
  const config = await loadConfig(configFile);
  const home = path.dirname(path.resolve(configFile));
  const store = path.resolve(home, config.store);
  const cache = path.join(home, 'cache');

  const folder = await realpath(folderArgument).catch((error) => {
    throw isMissing(error) ? new Error(`There is no folder ${folderArgument}`) : error;
  });
  for (const source of [folder, path.resolve(folderArgument)]) {
    if (isInside(source, store) || isInside(source, home)) {
      throw new Error(
        `The store (${store}) and the config file's folder (${home}) must be outside the folder you send`,
      );
    }
  }
  await requireTools(config);
  const files = await scan(folder);
  if (files.length === 0) {
    throw new Error(`No .mp3, .m4a, .wav, .flac or .mp4 file in ${folder}. Nothing was changed.`);
  }

  const known = config.packs.find((pack) => path.relative(pack.folder, folder) === '');
  const pack = known ?? newPack(folder);
  const manifestFile = path.join(store, manifestKey(pack.id));
  const previous = await readManifest(manifestFile);

  const failures: string[] = [];
  async function attempt<T>(name: string, work: () => Promise<T>): Promise<T | undefined> {
    try {
      return await work();
    } catch (error) {
      failures.push(`${name}: ${messageOf(error)}`);
      return undefined;
    }
  }

  const hashes = await mapLimit(files, CONCURRENCY, (file) =>
    attempt(file, () => sha256File(path.join(folder, file))),
  );
  // Identical sources are converted once.
  const sources = new Map<string, string[]>();
  for (const [index, file] of files.entries()) {
    const hash = hashes[index];
    if (hash) sources.set(hash, [...(sources.get(hash) ?? []), file]);
  }

  const inStore = new Map(
    previous?.pipeline.version === PIPELINE_VERSION
      ? previous.tracks.map((track) => [track.sourceSha256, track])
      : [],
  );
  let converted = 0;
  async function finish(sourceSha256: string, file: string): Promise<Finished> {
    const stored = inStore.get(sourceSha256);
    const done =
      (await recall(cache, sourceSha256)) ??
      (stored && (await restore(cache, stored, path.join(store, blobKey(stored.sha256)))));
    if (done) return done;

    const source = path.join(folder, file);
    const output = cachedMp3(cache, sourceSha256);
    const info = await probe(config, source);
    const tags = chooseTags(info.format.tags ?? {}, file);
    let hasCoverArt = false;
    await writeAtomic(output, async (temporary) => {
      hasCoverArt = await convert(config, source, info, tags, temporary);
    });
    const durationMs = Math.round(Number((await probe(config, output)).format.duration) * 1000);
    if (!(durationMs > 0)) throw new Error('It has no sound');
    const finished: Finished = {
      sha256: await sha256File(output),
      sourceSha256,
      ...tags,
      durationMs,
      sizeBytes: (await stat(output)).size,
      hasCoverArt,
    };
    await remember(cache, finished);
    converted++;
    log(`Converted ${file}`);
    return finished;
  }

  const results = await mapLimit([...sources], CONCURRENCY, ([sourceSha256, same]) =>
    attempt(same.join(', '), () => finish(sourceSha256, same[0] as string)),
  );
  if (failures.length > 0) {
    throw new Error(
      `${failures.length} failed, so the pack was not changed. Fix or remove them, then send again:\n\n${failures.sort().join('\n\n')}`,
    );
  }
  const finished = results.filter((result) => result !== undefined);

  // The id is saved first: a run that stops after this line is picked up by the next one.
  if (!known) await saveConfig(configFile, { ...config, packs: [...config.packs, pack] });
  for (const { sha256, sourceSha256, sizeBytes } of finished) {
    const blob = path.join(store, blobKey(sha256));
    if (await hasSize(blob, sizeBytes)) continue;
    await writeAtomic(blob, (temporary) => copyFile(cachedMp3(cache, sourceSha256), temporary));
  }

  const tracks = nameTracks(finished, previous?.tracks ?? []);
  const sameTracks = isDeepStrictEqual(tracks, previous?.tracks);
  const manifest = ManifestSchema.parse({
    schemaVersion: 1,
    packId: pack.id,
    title: pack.title,
    revision: (previous?.revision ?? 0) + (sameTracks ? 0 : 1),
    generatedAt: new Date().toISOString(),
    pipeline: {
      version: PIPELINE_VERSION,
      codec: 'mp3',
      bitrateKbps: BITRATE_KBPS,
      id3: ID3_VERSION,
    },
    tracks,
  } satisfies Manifest);
  if (previous && isDeepStrictEqual({ ...manifest, generatedAt: previous.generatedAt }, previous)) {
    return { manifest: previous, manifestFile, converted, changed: false };
  }
  await writeAtomic(manifestFile, (temporary) =>
    writeFile(temporary, `${JSON.stringify(manifest, null, 2)}\n`),
  );
  return { manifest, manifestFile, converted, changed: true };
}
