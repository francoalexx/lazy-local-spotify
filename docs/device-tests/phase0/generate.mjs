// Makes every file the Phase 0 page needs, in public/media/ (gitignored), then checks them.
// Usage: node docs/device-tests/phase0/generate.mjs
// All audio and art is synthesized. Safe to re-run: it starts by deleting its own output folder.
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { crc32 } from 'node:zlib';
import { CONCURRENCY, MEDIA_DIR, main, mapLimit, requireTool, run } from './tools.mjs';
import { verify } from './verify.mjs';

const ARTIST = 'Lazy Local Test';
const SMALL_SECONDS = 25; // about 1 MB at 320 kbps
const LARGE_SECONDS = 210; // 3.5 minutes, about 8 MB at 320 kbps
const LARGEST_BATCH = 50;
const ZIP_TRACKS = 5;

// Each cover is a plain colour with a number of white bars, so it can be named at a glance.
const ART = {
  small: { px: 600, color: '0x546E7A', bars: 1 }, // grey
  large: { px: 600, color: '0x00796B', bars: 2 }, // teal
  zip: { px: 600, color: '0x6D4C41', bars: 3 }, // brown
  'same-a': { px: 600, color: '0xE65100', bars: 1 }, // orange
  'same-b': { px: 600, color: '0x212121', bars: 5 }, // black
  'v23-300': { px: 300, color: '0xC62828', bars: 1 }, // red
  'v23-600': { px: 600, color: '0x2E7D32', bars: 2 }, // green
  'v24-300': { px: 300, color: '0x1565C0', bars: 3 }, // blue
  'v24-600': { px: 600, color: '0x6A1B9A', bars: 4 }, // purple
};

/** One step per track, a semitone apart, so neighbouring tracks sound different. */
const toneFor = (index) => `sine=frequency=${(110 * 2 ** (index / 12)).toFixed(2)}`;

function track(url, title, art, audio, options = {}) {
  return {
    url: `media/${url}`,
    filename: `${ARTIST} - ${title}.mp3`,
    title,
    artist: ARTIST,
    // One album per cover: Spotify may keep one picture per album, which would spoil the cover-art test.
    album: `Phase 0 ${art}`,
    seconds: SMALL_SECONDS,
    id3: '2.3',
    art,
    artUrl: `media/art/${art}.jpg`,
    artPx: ART[art].px,
    audio,
    ...options,
  };
}

function numbered(count, set, name, options) {
  return Array.from({ length: count }, (_, index) => {
    const number = String(index + 1).padStart(2, '0');
    return track(`${set}/${number}.mp3`, `${name} ${number}`, set, toneFor(index), options);
  });
}

function tagTrack(index, id3, px) {
  const key = `v${id3.replace('.', '')}-${px}`;
  return track(`tags/${key}.mp3`, `ID3v${id3} Art ${px}`, key, toneFor(12 + index * 4), { id3 });
}

const sameName = { filename: `${ARTIST} - Same Name.mp3` };

const sets = {
  small: numbered(LARGEST_BATCH, 'small', 'Small'),
  large: numbered(LARGEST_BATCH, 'large', 'Large', { seconds: LARGE_SECONDS }),
  same: [
    track('same/a.mp3', 'Same Name A low steady', 'same-a', 'sine=frequency=220', sameName),
    track(
      'same/b.mp3',
      'Same Name B high pulsing',
      'same-b',
      'sine=frequency=880,tremolo=f=4:d=1',
      sameName,
    ),
  ],
  tags: [
    tagTrack(0, '2.3', 300),
    tagTrack(1, '2.3', 600),
    tagTrack(2, '2.4', 300),
    tagTrack(3, '2.4', 600),
  ],
  zip: numbered(ZIP_TRACKS, 'zip', 'Zip'),
};

const onDisk = (url) => path.join(MEDIA_DIR, ...url.split('/').slice(1));

async function makeArt([key, { px, color, bars }]) {
  const unit = px / 12;
  const boxes = Array.from({ length: bars }, (_, index) => {
    const x = unit * (1 + index * 2);
    return `drawbox=x=${x}:y=${unit * 2}:w=${unit}:h=${unit * 8}:color=white:t=fill`;
  });
  // ffmpeg's mjpeg encoder only writes baseline JPEG. verify.mjs checks that.
  await run('ffmpeg', [
    ...['-hide_banner', '-loglevel', 'error', '-y'],
    ...['-f', 'lavfi', '-i', `color=c=${color}:s=${px}x${px}`],
    ...['-vf', [...boxes, 'format=yuvj420p'].join(',')],
    ...['-frames:v', '1', '-update', '1', '-c:v', 'mjpeg', '-q:v', '3'],
    path.join(MEDIA_DIR, 'art', `${key}.jpg`),
  ]);
}

async function makeTrack(item) {
  await run('ffmpeg', [
    ...['-hide_banner', '-loglevel', 'error', '-y'],
    ...['-f', 'lavfi', '-i', item.audio],
    ...['-i', path.join(MEDIA_DIR, 'art', `${item.art}.jpg`)],
    ...['-map', '0:a:0', '-map', '1:v:0', '-map_metadata', '-1', '-t', String(item.seconds)],
    ...['-c:a', 'libmp3lame', '-b:a', '320k', '-ac', '2', '-ar', '44100'],
    ...['-c:v', 'copy', '-disposition:v:0', 'attached_pic'],
    ...['-metadata:s:v', 'title=Album cover', '-metadata:s:v', 'comment=Cover (front)'],
    ...['-metadata', `title=${item.title}`, '-metadata', `artist=${item.artist}`],
    ...['-metadata', `album=${item.album}`],
    ...['-id3v2_version', item.id3 === '2.3' ? '3' : '4', '-write_id3v1', '0'],
    onDisk(item.url),
  ]);
}

/** A plain zip without compression: MP3 does not shrink, and Node has no zip writer. */
function buildZip(entries) {
  const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // a fixed date keeps re-runs identical
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    // The fields both headers share: version, flags (UTF-8 names), method, time, date, CRC, sizes, lengths.
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0);
    shared.writeUInt16LE(0x0800, 2);
    shared.writeUInt16LE(DATE, 8);
    shared.writeUInt32LE(crc32(data), 10);
    shared.writeUInt32LE(data.length, 14);
    shared.writeUInt32LE(data.length, 18);
    shared.writeUInt16LE(nameBytes.length, 22);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    shared.copy(central, 6);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);

    const signature = Buffer.alloc(4);
    signature.writeUInt32LE(0x04034b50, 0);
    locals.push(signature, shared, nameBytes, data);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

await main(async () => {
  await Promise.all([requireTool('ffmpeg'), requireTool('ffprobe')]);

  await rm(MEDIA_DIR, { recursive: true, force: true });
  for (const folder of ['art', ...Object.keys(sets)]) {
    await mkdir(path.join(MEDIA_DIR, folder), { recursive: true });
  }

  const tracks = Object.values(sets).flat();
  console.log(`Making ${tracks.length} MP3s, ${CONCURRENCY} at a time...`);
  await mapLimit(Object.entries(ART), makeArt);
  let finished = 0;
  // Longest first, so no slow track is left to run alone at the end.
  await mapLimit(
    tracks.toSorted((a, b) => b.seconds - a.seconds),
    async (item) => {
      await makeTrack(item);
      item.sizeBytes = (await stat(onDisk(item.url))).size;
      finished++;
      if (finished % 10 === 0) console.log(`  ${finished} of ${tracks.length}`);
    },
  );

  const zipBytes = buildZip(
    await Promise.all(
      sets.zip.map(async (item) => ({
        name: item.filename,
        data: await readFile(onDisk(item.url)),
      })),
    ),
  );
  const zip = { url: 'media/lazy-local-test.zip', sizeBytes: zipBytes.length };
  await writeFile(onDisk(zip.url), zipBytes);

  // Written last: the page treats a missing manifest as "the generator has not finished".
  await writeFile(path.join(MEDIA_DIR, 'manifest.json'), JSON.stringify({ sets, zip }, null, 2));
  await verify();
});
