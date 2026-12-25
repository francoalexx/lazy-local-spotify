import { describe, expect, test } from 'vitest';
import * as contracts from '../src/index.ts';
import {
  blobKey,
  buildShareLink,
  FilenameSchema,
  isLinkId,
  isLinkToken,
  isPackId,
  isSha256,
  linksKey,
  manifestKey,
  PipelineSchema,
  parseShareLink,
  savedKey,
} from '../src/index.ts';

const sha256 = '28ff7bda35b27c05a41862de81ac980e527549917fc9b9de51c5c66a61890bd6';
const packId = 'pk_7f3k2m9x';
const token = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';

test('ids, hashes and tokens', () => {
  expect(isPackId(packId)).toBe(true);
  for (const bad of ['', '7f3k2m9x', 'pk_7F3K2M9X', 'pk_7f3k2m9', 'pk_7f3k2m9x\n', 'pk_../../ab'])
    expect(isPackId(bad), bad).toBe(false);

  expect(isLinkId('lk_1')).toBe(true);
  expect(isLinkId('lk_120')).toBe(true);
  for (const bad of ['', 'lk_', 'lk_0', 'lk_01', 'lk_1/..', 'pk_1'])
    expect(isLinkId(bad), bad).toBe(false);

  expect(isSha256(sha256)).toBe(true);
  for (const bad of [sha256.toUpperCase(), sha256.slice(1), `${sha256}0`])
    expect(isSha256(bad), bad).toBe(false);

  expect(isLinkToken(token)).toBe(true);
  // Too short, padded, plain base64, and a last character that 32 bytes cannot produce.
  for (const bad of [
    token.slice(1),
    `${token}=`,
    token.replace('A', '+'),
    `${token.slice(0, -1)}9`,
  ])
    expect(isLinkToken(bad), bad).toBe(false);
});

test('R2 keys match the plan, and refuse a malformed part', () => {
  expect(blobKey(sha256)).toBe(`blobs/${sha256}.mp3`);
  expect(manifestKey(packId)).toBe('packs/pk_7f3k2m9x/manifest.json');
  expect(linksKey(packId)).toBe('packs/pk_7f3k2m9x/links.json');
  expect(savedKey(packId, 'lk_1')).toBe('packs/pk_7f3k2m9x/saved/lk_1.json');

  expect(() => blobKey('../x')).toThrow(TypeError);
  expect(() => manifestKey('..')).toThrow(TypeError);
  expect(() => linksKey('')).toThrow(TypeError);
  expect(() => savedKey(packId, '../links')).toThrow(TypeError);
});

test('filenames refuse every character the plan bans, and broken Unicode', () => {
  expect(FilenameSchema.safeParse("Artist - It's (Live) [2] & more.mp3").success).toBe(true);
  for (const char of [
    '/',
    '\\',
    ':',
    '*',
    '?',
    '"',
    '<',
    '>',
    '|',
    '\n',
    '\u0000',
    '\u007f',
    '\ud800',
  ])
    expect(FilenameSchema.safeParse(`Artist - A${char}B.mp3`).success, JSON.stringify(char)).toBe(
      false,
    );
});

describe('share link', () => {
  test('matches the plan', () => {
    expect(buildShareLink({ origin: 'https://example.com', packId, token })).toBe(
      `https://example.com/p/pk_7f3k2m9x#t=${token}`,
    );
  });

  test.each([
    'https://example.com',
    'https://music.example.com:8443',
    'http://localhost:8787',
    'http://127.0.0.1:8787',
    'http://[::1]:8787',
  ])('builds and parses back: %s', (origin) => {
    const link = { origin, packId, token };
    expect(parseShareLink(buildShareLink(link))).toEqual(link);
  });

  test.each([
    'http://example.com',
    'http://localhost.example.com',
    'https://example.com/',
    'https://user@example.com',
    'https://:443',
    'https://example.com:99999',
    'http://localhost:99999',
    'https://<host>',
    'example.com',
    'javascript:alert(1)',
    '',
  ])('refuses the origin %j', (origin) => {
    expect(() => buildShareLink({ origin, packId, token })).toThrow(TypeError);
    expect(parseShareLink(`${origin}/p/${packId}#t=${token}`)).toBeNull();
  });

  test('the error does not contain the token', () => {
    expect(() => buildShareLink({ origin: 'https://example.com', packId: 'x', token })).toThrow(
      /^Malformed origin, pack id or token$/,
    );
  });

  test.each([
    `https://example.com/p/${packId}`,
    `https://example.com/p/${packId}#t=`,
    `https://example.com/p/${packId}?t=${token}`,
    `https://example.com/p/${packId}#t=${token}&x=1`,
    `https://example.com/q/${packId}#t=${token}`,
    `https://example.com/p/nope#t=${token}`,
    ` https://example.com/p/${packId}#t=${token}`,
  ])('does not parse %j', (url) => {
    expect(parseShareLink(url)).toBeNull();
  });
});

test('the constants are the plan’s starting values and fit the manifest', () => {
  expect(contracts.PIPELINE_VERSION).toBe(1);
  expect(contracts.COVER_ART_MAX_PX).toBe(600);
  expect(contracts.SHARE_BATCH_SIZE).toBe(5);
  expect(
    PipelineSchema.parse({
      version: contracts.PIPELINE_VERSION,
      codec: 'mp3',
      bitrateKbps: contracts.BITRATE_KBPS,
      id3: contracts.ID3_VERSION,
    }),
  ).toEqual({ version: 1, codec: 'mp3', bitrateKbps: 320, id3: '2.3' });
});

test('the app skeletons can still import packageName', () => {
  expect(contracts.packageName).toBe('@lazylocal/contracts');
});
