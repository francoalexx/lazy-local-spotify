import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import {
  blobKey,
  CreateLinkResponseSchema,
  linksKey,
  ManifestSchema,
  manifestKey,
  parseShareLink,
} from '@lazylocal/contracts';
import { describe, expect, test } from 'vitest';
import { sha256File } from '../src/files.ts';
import { createLink, describeLink, listLinks, revokeLink } from '../src/links.ts';
import { Remote } from '../src/remote.ts';
import { serve } from '../src/serve.ts';
import { makeAudio } from './media.ts';
import { at, config, folder, home, run, store, wide } from './sandbox.ts';
import { adminKey, onServer, served } from './server.ts';

const setConfig = (settings: object) => writeFileSync(config, JSON.stringify(settings));

describe('sending to a server', () => {
  test('only what the server lacks is uploaded, and the first send makes the share link', async () => {
    makeAudio(at('a.wav'), { tone: 300 });
    makeAudio(at('b.flac'), { tone: 500, art: wide });
    const lines: string[] = [];
    const first = await run(lines);
    expect(first).toMatchObject({ converted: 2, stored: 2, changed: true, place: served.url });
    const { manifest } = first;
    expect(lines.filter((line) => line.startsWith('Uploaded')).sort()).toEqual(
      manifest.tracks.map((track) => `Uploaded ${track.filename}`).sort(),
    );
    for (const track of manifest.tracks) {
      expect(await sha256File(onServer(blobKey(track.sha256)))).toBe(track.sha256);
    }
    const stored = JSON.parse(readFileSync(onServer(manifestKey(manifest.packId)), 'utf8'));
    expect(ManifestSchema.parse(stored)).toEqual(manifest);
    // With a server, the sender's own store is not used.
    expect(existsSync(store())).toBe(false);

    const link = parseShareLink(first.links?.created ?? '');
    expect(link).toMatchObject({ origin: served.url, packId: manifest.packId });
    expect(first.links?.count).toBe(1);
    // The server keeps a hash of the token, never the token.
    expect(readFileSync(onServer(linksKey(manifest.packId)), 'utf8')).not.toContain(link?.token);

    expect(await run()).toEqual({
      ...first,
      converted: 0,
      stored: 0,
      changed: false,
      links: { count: 1 },
    });

    makeAudio(at('c.wav'), { tone: 700 });
    const third = await run();
    expect(third).toMatchObject({ converted: 1, stored: 1, changed: true, links: { count: 1 } });
    expect(third.manifest.revision).toBe(2);
  });

  test('a lost cache converts and uploads nothing that the server still has', async () => {
    makeAudio(at('a.wav'), { tone: 300 });
    makeAudio(at('b.wav'), { tone: 500 });
    const { manifest } = await run();
    rmSync(path.join(home, 'cache'), { recursive: true });
    expect(await run()).toMatchObject({ converted: 0, stored: 0, changed: false, manifest });

    // One MP3 is gone from the server too: that one is made and uploaded again, with the same bytes.
    const [gone] = manifest.tracks;
    rmSync(onServer(blobKey(gone?.sha256 ?? '')));
    expect(await run()).toMatchObject({ converted: 1, stored: 1, changed: false, manifest });
    expect(await sha256File(onServer(blobKey(gone?.sha256 ?? '')))).toBe(gone?.sha256);
  });

  test('a wrong admin key is refused, and the message does not repeat it', async () => {
    makeAudio(at('a.wav'));
    setConfig({ server: served.url, adminKey: 'not-the-key' });
    const failed = await run().catch((error: Error) => error);
    expect(String(failed)).toMatch(/refused the admin key/);
    expect(String(failed)).not.toContain('not-the-key');
    expect(existsSync(onServer('packs'))).toBe(false);
  });

  test.each([
    [{ server: 'http://example.com', adminKey: 'k' }, /"server" must be an address like/],
    [{ server: 'https://example.com/', adminKey: 'k' }, /"server" must be an address like/],
    [{ server: 'https://user:secret@example.com', adminKey: 'k' }, /"server" must be an address/],
    [{ server: 'https://example.com' }, /"server" is set in .*, but "adminKey" is not/],
    [{ adminKey: 7 }, /"adminKey" must be a text/],
  ])('settings that cannot work are refused: %j', async (settings, message) => {
    makeAudio(at('a.wav'));
    setConfig(settings);
    await expect(run()).rejects.toThrow(message);
  });
});

describe('links', () => {
  test('made, listed and revoked, by folder or by pack id', async () => {
    makeAudio(at('a.wav'));
    const { manifest } = await run();
    const now = Date.parse('2026-12-25T12:00:00Z');
    const made = await createLink(config, folder, 'sis', 30, now);
    expect(made.id).toBe('lk_2');
    expect(parseShareLink(made.url)).toMatchObject({ packId: manifest.packId });

    const links = await listLinks(config, manifest.packId);
    expect(links).toMatchObject([
      { id: 'lk_1', label: 'First link', expiresAt: null, revokedAt: null },
      { id: 'lk_2', label: 'sis', expiresAt: '2027-01-24T12:00:00.000Z', revokedAt: null },
    ]);
    const [first, second] = links.map((link) => describeLink(link, now));
    expect(first).toMatch(/^lk_1 {2}active, made \d{4}-\d\d-\d\d {2}First link$/);
    expect(second).toMatch(/^lk_2 {2}active until 2027-01-24, made .* {2}sis$/);
    const [, later] = links.map((link) => describeLink(link, Date.parse('2027-02-01T00:00:00Z')));
    expect(later).toMatch(/^lk_2 {2}expired 2027-01-24/);

    await revokeLink(config, folder, 'lk_1');
    const [revoked] = await listLinks(config, folder);
    expect(describeLink(revoked as (typeof links)[number])).toMatch(/^lk_1 {2}revoked \d{4}/);
    await expect(revokeLink(config, folder, 'lk_9')).rejects.toThrow(/no link lk_9/);
    await expect(revokeLink(config, folder, '../x')).rejects.toThrow(/no link/);
  });

  test('a folder that was not sent, and a config file without a server', async () => {
    makeAudio(at('a.wav'));
    await expect(listLinks(config, folder)).rejects.toThrow(/has no pack for .* Send the folder/);
    await expect(listLinks(config, 'pk_00000000')).rejects.toThrow(/has no pack for pk_00000000/);
    setConfig({});
    await expect(createLink(config, folder, 'x', undefined)).rejects.toThrow(/names none/);
  });

  test('a pack that the server does not have', async () => {
    setConfig({
      server: served.url,
      adminKey,
      packs: [{ id: 'pk_00000000', title: 'Gone', folder }],
    });
    await expect(listLinks(config, folder)).rejects.toThrow(/has no pack pk_00000000 yet/);
    await expect(createLink(config, folder, 'x', undefined)).rejects.toThrow(/Send its folder/);
  });
});

describe('lazylocal serve', () => {
  test('the page, a part of a track, and a share link with its own address', async () => {
    makeAudio(at('a.wav'));
    const { manifest, links } = await run();
    const link = parseShareLink(links?.created ?? '');
    const [track] = manifest.tracks;

    const page = await fetch(`${served.url}/p/${manifest.packId}`);
    expect(page.status).toBe(200);
    expect(page.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
    expect(await page.text()).toContain('<title>Lazy Local</title>');

    const part = await fetch(
      `${served.url}/api/v1/packs/${manifest.packId}/tracks/${track?.sha256}`,
      {
        headers: { Authorization: `Bearer ${link?.token}`, Range: 'bytes=0-9' },
      },
    );
    expect(part.status).toBe(206);
    expect(part.headers.get('Content-Range')).toBe(`bytes 0-9/${track?.sizeBytes}`);
    expect(
      Buffer.from(await part.arrayBuffer())
        .subarray(0, 3)
        .toString(),
    ).toBe('ID3');

    // Whatever the Host header says, the link names the server itself.
    const body = JSON.stringify({ label: 'x', expiresAt: null });
    const answer = await new Promise<string>((resolve, reject) => {
      const headers = { Host: 'elsewhere.example', Authorization: `Bearer ${adminKey}` };
      const path = `/api/v1/admin/packs/${manifest.packId}/links`;
      const sent = request(`${served.url}${path}`, { method: 'POST', headers }, (response) => {
        response.setEncoding('utf8').on('data', resolve);
      });
      sent.on('error', reject).end(body);
    });
    const made = CreateLinkResponseSchema.parse(JSON.parse(answer));
    expect(parseShareLink(made.url)?.origin).toBe(served.url);
  });

  test('a port that is taken', async () => {
    const port = Number(new URL(served.url).port);
    await expect(serve(config, port)).rejects.toThrow(`Port ${port} is in use`);
  });
});

describe('a server with a problem', () => {
  /** A server that gives each of these answers once, then 200. */
  async function failing(statuses: number[]) {
    const seen: (string | undefined)[] = [];
    const server = createServer((incoming, response) => {
      seen.push(incoming.headers.authorization);
      response.writeHead(statuses.shift() ?? 200).end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const remote = new Remote(`http://127.0.0.1:${port}`, 'the-key', [0, 0]);
    return { remote, seen, close: () => new Promise((resolve) => server.close(resolve)) };
  }
  const hash = '0'.repeat(64);

  test('its own faults are tried again, twice', async () => {
    const twice = await failing([500, 503]);
    expect(await twice.remote.hasBlob(hash)).toBe(true);
    expect(twice.seen).toEqual(Array(3).fill('Bearer the-key'));
    await twice.close();

    const always = await failing([500, 500, 500]);
    const failed = await always.remote.hasBlob(hash).catch((error: Error) => error);
    expect(String(failed)).toMatch(/answered 500 to HEAD http:.*\/api\/v1\/admin\/blobs\/0{64}$/);
    expect(String(failed)).not.toContain('the-key');
    await always.close();
  });

  test('a refusal is not tried again, and a redirect is not followed', async () => {
    const refusing = await failing([400]);
    await expect(refusing.remote.hasBlob(hash)).rejects.toThrow(/answered 400/);
    expect(refusing.seen).toHaveLength(1);
    await refusing.close();

    const moved = await failing([302]);
    await expect(moved.remote.hasBlob(hash)).rejects.toThrow(/answered 302/);
    expect(moved.seen).toHaveLength(1);
    await moved.close();
  });

  test('a server that is not there', async () => {
    const gone = await failing([]);
    await gone.close();
    const failed = await gone.remote.hasBlob(hash).catch((error: Error) => error);
    expect(String(failed)).toMatch(/Cannot reach http:\/\/127\.0\.0\.1:\d+\. Check "server"/);
  });
});
