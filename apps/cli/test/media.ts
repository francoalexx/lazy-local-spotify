import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Test audio and art, made with the ffmpeg on PATH. To test another version, put it first on PATH.

function ffmpeg(args: string[], input = Buffer.alloc(0)): void {
  const common = ['-hide_banner', '-nostdin', '-v', 'error', '-y'];
  execFileSync('ffmpeg', [...common, ...args], { input, stdio: 'pipe' });
}

export function ffprobe(file: string, ...args: string[]) {
  const common = ['-v', 'error', '-print_format', 'json'];
  return JSON.parse(execFileSync('ffprobe', [...common, ...args, file], { encoding: 'utf8' }));
}

export function makePicture(file: string, size: string): void {
  const source = ['-f', 'lavfi', '-i', `testsrc=s=${size}`, '-frames:v', '1'];
  ffmpeg([...source, '-c:v', 'png', '-f', 'image2pipe', file]);
}

interface Audio {
  tone?: number;
  rate?: number;
  seconds?: number;
  /** A picture to embed. */
  art?: string;
  /** Adds a moving picture. */
  video?: boolean;
  tags?: Record<string, string>;
  codec?: string[];
}

/** A short mono tone; ffmpeg picks the codec from the extension unless `codec` says otherwise. */
export function makeAudio(file: string, options: Audio = {}): void {
  const { tone = 440, rate = 44100, seconds = 0.5, art, video, tags = {}, codec = [] } = options;
  mkdirSync(path.dirname(file), { recursive: true });
  // The picture comes through a pipe: ffmpeg reads a % in an image's path as a pattern.
  const embed = ['-i', 'pipe:0', '-map', '0:a', '-map', '1:v', '-disposition:v', 'attached_pic'];
  const args = [
    ...['-f', 'lavfi', '-i', `sine=frequency=${tone}:sample_rate=${rate}:duration=${seconds}`],
    ...(art ? [...embed, '-c:v', 'mjpeg', '-pix_fmt', 'yuvj420p'] : []),
    ...(video ? ['-f', 'lavfi', '-i', `testsrc=s=64x64:d=${seconds}`, '-c:v', 'mpeg4'] : []),
    ...Object.entries(tags).flatMap(([key, value]) => ['-metadata', `${key}=${value}`]),
    ...codec,
  ];
  ffmpeg([...args, file], art ? readFileSync(art) : undefined);
}

/** The size and hash of every audio packet. */
export const audioPackets = (file: string): unknown[] =>
  ffprobe(
    ...([file, '-select_streams', 'a:0', '-show_entries', 'packet=size,data_hash'] as const),
    ...['-show_packets', '-show_data_hash', 'md5'],
  ).packets.map((packet: Record<string, unknown>) => [packet.size, packet.data_hash]);

/** What ffprobe does not say about an MP3: the ID3 version, and the bytes of its picture. */
export function readMp3(file: string) {
  const bytes = readFileSync(file);
  const start = bytes.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  let frame: number | undefined;
  // Walk the JPEG's segments to its frame header: 0xc0 is baseline, 0xc2 is progressive.
  for (let at = start + 2; start >= 0 && at < bytes.length; at += 2 + bytes.readUInt16BE(at + 2)) {
    const marker = bytes.readUInt8(at + 1);
    if (marker >= 0xc0 && marker <= 0xc2) {
      frame = marker;
      break;
    }
  }
  return {
    bytes,
    id3: bytes.toString('latin1', 0, 3) === 'ID3' ? `2.${bytes[3]}` : undefined,
    hasId3v1: bytes.toString('latin1', bytes.length - 128, bytes.length - 125) === 'TAG',
    jpegFrame: frame,
  };
}
