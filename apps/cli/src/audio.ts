import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { BITRATE_KBPS, COVER_ART_MAX_PX, ID3_VERSION } from '@lazylocal/contracts';
import { isMissing, sha256File } from './files.ts';
import type { Tags } from './tags.ts';

export interface Tools {
  ffmpeg: string;
  ffprobe: string;
}

interface Stream {
  index: number;
  codec_type?: string;
  codec_name?: string;
  sample_rate?: string;
  duration?: string;
  disposition?: { attached_pic?: number };
}

export interface Probe {
  streams: Stream[];
  format: { duration?: string; tags?: Record<string, string> };
}

const execFileAsync = promisify(execFile);

/** Runs a program with an argument array (never a shell string). An error carries what it printed. */
async function run(command: string, args: string[], input?: Buffer): Promise<Buffer> {
  const running = execFileAsync(command, args, {
    encoding: 'buffer',
    maxBuffer: Number.POSITIVE_INFINITY,
    windowsHide: true,
  });
  // A program that stops early closes its input. Its exit code tells why, so the broken pipe says nothing new.
  running.child.stdin?.on('error', () => {}).end(input);
  try {
    return (await running).stdout;
  } catch (error) {
    if (isMissing(error)) throw error;
    // The first lines name the problem; newer versions of ffmpeg add ten more about stopping.
    const { stderr } = error as { stderr?: Buffer };
    const reason = stderr?.toString().trim().split(/\r?\n/, 2).join('\n');
    throw new Error(reason || `${command} failed`, { cause: error });
  }
}

async function requireTool(command: string): Promise<void> {
  try {
    await run(command, ['-version']);
  } catch (error) {
    if (!isMissing(error)) throw error;
    throw new Error(`"${command}" was not found. Install FFmpeg (it includes ffmpeg and ffprobe), then open a new terminal:
  Windows: winget install Gyan.FFmpeg
  macOS:   brew install ffmpeg
  Linux:   use your package manager, for example: sudo apt install ffmpeg
If it is installed but not on PATH, set "ffmpeg" and "ffprobe" in the config file.`);
  }
}

export async function requireTools(tools: Tools): Promise<void> {
  await Promise.all([requireTool(tools.ffmpeg), requireTool(tools.ffprobe)]);
}

export async function probe(tools: Tools, file: string): Promise<Probe> {
  const args = ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file];
  return JSON.parse((await run(tools.ffprobe, args)).toString());
}

/** How long a FLAC says it is. Other formats are left out: a good M4A can have gaps, and an MP3's length is a guess. */
export function statedSeconds({ streams }: Probe): number | undefined {
  const audio = streams.find((stream) => stream.codec_type === 'audio');
  return audio?.codec_name === 'flac' ? Number(audio.duration) || undefined : undefined;
}

// -xerror: without it ffmpeg reports success for a damaged source and writes half a track. Some versions still do for
// a FLAC that is cut off, so the length of the result is checked too (statedSeconds).
const FFMPEG = ['-hide_banner', '-nostdin', '-v', 'error', '-xerror', '-y'];
const isPicture = (stream: Stream): boolean => stream.disposition?.attached_pic === 1;

/** A baseline JPEG (the only kind ffmpeg's encoder writes) with nothing in it but the picture. */
function makeCover(tools: Tools, input: string, stream: string, bytes?: Buffer): Promise<Buffer> {
  const max = COVER_ART_MAX_PX;
  const filters = [
    `scale=min(${max}\\,iw):min(${max}\\,ih):force_original_aspect_ratio=decrease`,
    'format=yuvj420p',
    'sidedata=delete', // newer versions would copy the colour profile
  ];
  const args = [
    ...[...FFMPEG, '-i', input, '-map', stream, '-frames:v', '1', '-vf', filters.join(',')],
    // One thread: the encoder's output depends on how many it uses.
    ...['-c:v', 'mjpeg', '-q:v', '3', '-threads', '1', '-flags:v', '+bitexact'],
    ...['-f', 'mjpeg', 'pipe:1'],
  ];
  return run(tools.ffmpeg, args, bytes);
}

/** The art to use: a picture stream in the source, or an image file beside it. */
export type Cover = { stream: number } | { file: string; sha256: string };

/** The picture in the source, else one of the usual files beside it, else none. */
export async function findCover(source: string, info: Probe): Promise<Cover | undefined> {
  const embedded = info.streams.find(isPicture);
  if (embedded) return { stream: embedded.index };

  const folder = path.dirname(source);
  // Regular files only: no folder, and no link to a picture somewhere else.
  const entries = await readdir(folder, { withFileTypes: true });
  const names = entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
  for (const wanted of ['cover.jpg', 'folder.jpg', 'front.jpg']) {
    const name = names.find((candidate) => candidate.toLowerCase() === wanted);
    if (!name) continue;
    const file = path.join(folder, name);
    return { file, sha256: await sha256File(file) };
  }
  return undefined;
}

async function readCover(tools: Tools, source: string, cover: Cover): Promise<Buffer> {
  if ('stream' in cover) {
    return makeCover(tools, source, `0:${cover.stream}`).catch((error: Error) => {
      throw new Error(`The picture in it is not usable: ${error.message}`);
    });
  }
  // Through a pipe, because ffmpeg reads a % in an image's path as a pattern.
  return makeCover(tools, 'pipe:0', '0:v:0', await readFile(cover.file)).catch((error: Error) => {
    const name = path.basename(cover.file);
    throw new Error(`${name} beside it is not a usable picture: ${error.message}`);
  });
}

/** Writes the finished MP3 to `output`. */
export async function convert(
  tools: Tools,
  source: string,
  info: Probe,
  tags: Tags,
  cover: Cover | undefined,
  output: string,
): Promise<void> {
  const audio = info.streams.filter((stream) => stream.codec_type === 'audio');
  if (!audio[0]) throw new Error('It has no audio');
  const isMp3 =
    audio.length === 1 &&
    audio[0].codec_name === 'mp3' &&
    info.streams.every((stream) => stream === audio[0] || isPicture(stream));
  const sampleRate = audio[0].sample_rate === '48000' ? '48000' : '44100';
  const encode = ['libmp3lame', '-b:a', `${BITRATE_KBPS}k`, '-ac', '2', '-ar', sampleRate];

  const picture = cover && (await readCover(tools, source, cover));
  const wanted = {
    title: tags.title,
    artist: tags.artist,
    album: tags.album,
    track: tags.trackNumber,
  };
  const args = [
    ...[...FFMPEG, '-i', source],
    ...(picture ? ['-f', 'jpeg_pipe', '-i', 'pipe:0'] : []),
    ...['-map', '0:a:0', '-map_metadata', '-1', '-map_chapters', '-1'],
    ...['-c:a', ...(isMp3 ? ['copy'] : encode)],
    ...(picture
      ? [
          ...['-map', '1:v:0', '-c:v', 'copy', '-disposition:v:0', 'attached_pic'],
          ...['-metadata:s:v:0', 'title=Album cover', '-metadata:s:v:0', 'comment=Cover (front)'],
        ]
      : []),
    ...Object.entries(wanted).flatMap(([key, value]) =>
      value === null ? [] : ['-metadata', `${key}=${value}`],
    ),
    ...['-id3v2_version', ID3_VERSION.slice(2), '-write_id3v1', '0'],
    // No encoder version in the file, so the same source gives the same bytes.
    ...['-fflags', '+bitexact', '-flags:a', '+bitexact'],
    ...['-f', 'mp3', output],
  ];
  await run(tools.ffmpeg, args, picture);
}
