// Checks the generated files against public/media/manifest.json. generate.mjs runs it at the end.
// Usage, to repeat the checks alone: node docs/device-tests/phase0/verify.mjs
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { MEDIA_DIR, main, mapLimit, requireTool, run } from './tools.mjs';

const MAX_ASSET_BYTES = 25 * 1024 * 1024; // Cloudflare's limit for one static file
const onDisk = (url) => path.join(MEDIA_DIR, ...url.split('/').slice(1));

/** The marker that starts a JPEG's frame: 0xC0 is baseline, 0xC2 is progressive. */
function jpegFrameMarker(bytes) {
  let position = 2;
  while (position < bytes.length) {
    const marker = bytes[position + 1];
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return marker;
    position += 2 + bytes.readUInt16BE(position + 2);
  }
  return undefined;
}

async function checkTrack(item) {
  const file = onDisk(item.url);
  const [bytes, art, json] = await Promise.all([
    readFile(file),
    readFile(onDisk(item.artUrl)),
    run('ffprobe', [
      ...['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams'],
      file,
    ]),
  ]);
  const { format, streams } = JSON.parse(json);
  const audio = streams.filter((stream) => stream.codec_type === 'audio');
  const pictures = streams.filter((stream) => stream.codec_type === 'video');
  const picture = pictures[0] ?? {};
  // ffprobe reports neither the ID3 version nor CBR, so those come from the bytes. LAME writes "Info" in the
  // first audio frame for CBR and "Xing" for VBR. An ID3 size is four 7-bit bytes.
  const tagSize = 10 + bytes.subarray(6, 10).reduce((size, byte) => size * 128 + byte, 0);
  const firstFrame = bytes.subarray(tagSize, tagSize + 200);

  const checks = {
    'audio streams': [audio.length, 1],
    codec: [audio[0]?.codec_name, 'mp3'],
    bitrate: [audio[0]?.bit_rate, '320000'],
    'CBR header': [firstFrame.includes('Info') && !firstFrame.includes('Xing'), true],
    'sample rate': [audio[0]?.sample_rate, '44100'],
    channels: [audio[0]?.channels, 2],
    seconds: [Math.round(Number(format.duration)), item.seconds],
    'ID3 header': [bytes.toString('latin1', 0, 3), 'ID3'],
    'ID3 version': [`2.${bytes[3]}`, item.id3],
    'ID3v1 tag': [
      bytes.toString('latin1', bytes.length - 128, bytes.length - 125) === 'TAG',
      false,
    ],
    title: [format.tags?.title, item.title],
    artist: [format.tags?.artist, item.artist],
    album: [format.tags?.album, item.album],
    pictures: [pictures.length, 1],
    'attached picture': [picture.disposition?.attached_pic, 1],
    'picture codec': [picture.codec_name, 'mjpeg'],
    'picture size': [`${picture.width}x${picture.height}`, `${item.artPx}x${item.artPx}`],
    'baseline JPEG': [jpegFrameMarker(art) === 0xc0 && bytes.includes(art), true],
    'file size': [bytes.length, item.sizeBytes],
    'under the static file limit': [bytes.length <= MAX_ASSET_BYTES, true],
  };
  return Object.entries(checks)
    .filter(([, [actual, expected]]) => actual !== expected)
    .map(([name, [actual, expected]]) => `${item.url}: ${name} is ${actual}, expected ${expected}`);
}

async function checkSameName([a, b]) {
  const [first, second] = await Promise.all([readFile(onDisk(a.url)), readFile(onDisk(b.url))]);
  const ok = a.filename === b.filename && a.title !== b.title && !first.equals(second);
  return ok ? [] : ['same/: the two files must share a filename and differ in title and content'];
}

async function checkZip(zip, items) {
  const bytes = await readFile(onDisk(zip.url));
  const problems = [];
  if (bytes.length > MAX_ASSET_BYTES) problems.push(`${zip.url}: over the static file limit`);
  if (bytes.readUInt16LE(bytes.length - 12) !== items.length) {
    problems.push(`${zip.url}: wrong number of files`);
  }
  for (const item of items) {
    if (!bytes.includes(await readFile(onDisk(item.url))) || !bytes.includes(item.filename)) {
      problems.push(`${zip.url}: ${item.filename} is missing or damaged`);
    }
  }
  return problems;
}

const megabytes = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
const total = (items) => items.reduce((sum, item) => sum + item.sizeBytes, 0);

export async function verify() {
  await requireTool('ffprobe');
  let manifest;
  try {
    manifest = JSON.parse(await readFile(path.join(MEDIA_DIR, 'manifest.json'), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    throw new Error('No test files yet. Run generate.mjs first.');
  }
  const { sets, zip } = manifest;
  const tracks = Object.values(sets).flat();
  console.log(`Checking ${tracks.length} MP3s and the zip...`);
  const problems = (
    await Promise.all([
      mapLimit(tracks, checkTrack),
      checkSameName(sets.same),
      checkZip(zip, sets.zip),
    ])
  ).flat(2);
  if (problems.length > 0) {
    throw new Error(`${problems.length} checks failed:\n  ${problems.join('\n  ')}`);
  }

  console.log('All checks passed. Measured sizes (1 MB = 1,000,000 bytes):');
  for (const set of ['small', 'large']) {
    for (const count of [1, 5, 20, 50]) {
      console.log(`  ${set} x ${count}: ${megabytes(total(sets[set].slice(0, count)))}`);
    }
  }
  console.log(`  same-name pair: ${megabytes(total(sets.same))}`);
  console.log(`  four tag files: ${megabytes(total(sets.tags))}`);
  console.log(`  zip of ${sets.zip.length}: ${megabytes(zip.sizeBytes)}`);
  console.log(`  everything: ${megabytes(total(tracks) + zip.sizeBytes)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(verify);
