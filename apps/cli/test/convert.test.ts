import { cpSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { BITRATE_KBPS, COVER_ART_MAX_PX, ID3_VERSION } from '@lazylocal/contracts';
import { describe, expect, test } from 'vitest';
import { audioPackets, ffprobe, makeAudio, readMp3 } from './media.ts';
import { at, blob, run, small, wide } from './sandbox.ts';

const tags = {
  title: 'T\u00eftle \u6b4c',
  artist: 'Art/ist',
  album: 'Album',
  track: '3/12',
  comment: 'secret',
  genre: 'secret',
  date: '1999',
};

describe('every input format', () => {
  test.each([
    ['a.mp3', { codec: ['-b:a', '320k', '-ac', '2', '-write_id3v1', '1'] }, '44100'],
    ['a.m4a', { rate: 48000 }, '48000'],
    ['a.wav', { rate: 22050 }, '44100'],
    ['a.flac', { rate: 96000 }, '44100'],
    ['a.mp4', { rate: 48000, video: true }, '48000'],
  ])('%s', async (name, options, sampleRate) => {
    makeAudio(at(name), { ...options, tags });
    const { manifest } = await run();
    const [track] = manifest.tracks;
    expect(track).toMatchObject({
      filename: 'Artist - T\u00eftle \u6b4c.mp3',
      title: tags.title,
      artist: tags.artist,
      album: tags.album,
      trackNumber: 3,
      hasCoverArt: false,
      sizeBytes: statSync(blob(track)).size,
    });
    expect(track?.durationMs).toBeGreaterThan(450);
    expect(track?.durationMs).toBeLessThan(620);

    const { streams, format } = ffprobe(blob(track), '-show_format', '-show_streams');
    expect(streams).toHaveLength(1);
    expect(streams[0]).toMatchObject({
      codec_name: 'mp3',
      channels: 2,
      sample_rate: sampleRate,
      bit_rate: String(BITRATE_KBPS * 1000),
    });
    expect(format.tags).toEqual({
      title: tags.title,
      artist: tags.artist,
      album: tags.album,
      track: '3',
    });
    const { bytes, id3, hasId3v1 } = readMp3(blob(track));
    expect({ id3, hasId3v1 }).toEqual({ id3: ID3_VERSION, hasId3v1: false });
    expect(bytes.includes('secret')).toBe(false);
    expect(bytes.toString('latin1')).not.toMatch(/Lav[cf]\d/);
  });
});

test('a source that is already MP3 has its audio copied', async () => {
  const codec = ['-c:a', 'libmp3lame', '-b:a', '128k', '-id3v2_version', '4'];
  makeAudio(at('a.mp3'), { tags, art: wide, codec });
  const { manifest } = await run();
  const packets = audioPackets(at('a.mp3'));
  expect(packets.length).toBeGreaterThan(10);
  expect(audioPackets(blob(manifest.tracks[0]))).toEqual(packets);
});

describe('cover art', () => {
  async function picture() {
    const [track] = (await run()).manifest.tracks;
    const { streams } = ffprobe(blob(track), '-show_streams');
    const found = streams.find((stream: { codec_type: string }) => stream.codec_type === 'video');
    expect(track?.hasCoverArt).toBe(found !== undefined);
    if (!found) return undefined;
    expect(found).toMatchObject({ codec_name: 'mjpeg', disposition: { attached_pic: 1 } });
    expect(readMp3(blob(track)).jpegFrame).toBe(0xc0);
    return [found.width, found.height];
  }
  const scaledDown = [COVER_ART_MAX_PX, COVER_ART_MAX_PX / 2];

  test.each(['a.mp3', 'a.m4a', 'a.flac'])(
    'embedded in %s: used before a file, scaled down',
    async (name) => {
      makeAudio(at(name), { art: wide });
      cpSync(small, at('cover.jpg'));
      expect(await picture()).toEqual(scaledDown);
    },
  );

  test('beside the file: cover before folder, whatever its case, and never scaled up', async () => {
    makeAudio(at('a.wav'));
    cpSync(wide, at('folder.jpg'));
    cpSync(small, at('Cover.JPG'));
    expect(await picture()).toEqual([100, 60]);
  });

  test('a folder called cover.jpg does not hide folder.jpg', async () => {
    makeAudio(at('a.wav'));
    mkdirSync(at('cover.jpg'));
    cpSync(small, at('folder.jpg'));
    expect(await picture()).toEqual([100, 60]);
  });

  // Windows lets only some users make a link to a file.
  test.skipIf(process.platform === 'win32')('a link is not followed', async () => {
    makeAudio(at('a.wav'));
    symlinkSync(wide, at('cover.jpg'));
    cpSync(small, at('folder.jpg'));
    expect(await picture()).toEqual([100, 60]);
  });

  test('none, also when the source has a moving picture', async () => {
    makeAudio(at('a.mp4'), { video: true });
    expect(await picture()).toBeUndefined();
  });

  test('an embedded picture that cannot be read stops the send', async () => {
    makeAudio(at('a.mp3'), { art: small });
    const bytes = readFileSync(at('a.mp3'));
    bytes.fill(0, bytes.indexOf(Buffer.from([0xff, 0xd8, 0xff])), bytes.indexOf('Info') - 200);
    writeFileSync(at('a.mp3'), bytes);
    await expect(run()).rejects.toThrow(
      /^1 failed.*\n\na\.mp3: The picture in it is not usable: ./s,
    );
  });

  test('a file that is not a picture stops the send', async () => {
    makeAudio(at('a.wav'));
    writeFileSync(at('front.jpg'), 'not a picture');
    await expect(run()).rejects.toThrow(/a\.wav: front\.jpg beside it is not a usable picture/);
  });
});
