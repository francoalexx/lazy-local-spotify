import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  blobKey,
  CreateLinkResponseSchema,
  linksKey,
  type Manifest,
  ManifestSchema,
  manifestKey,
  parseShareLink,
} from '@lazylocal/contracts';
import { describe, expect, test, vi } from 'vitest';
import { mapLimit, sha256File } from '../src/files.ts';
import { createLink, describeLink, listLinks, revokeLink } from '../src/links.ts';
import { Remote } from '../src/remote.ts';
import { serve } from '../src/serve.ts';
import { makeAudio } from './media.ts';
import { at, config, folder, home, run, small, store, wide } from './sandbox.ts';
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

    // A cover image that changes after that is still noticed.
    cpSync(small, at('cover.jpg'));
    const covered = await run();
    expect(covered).toMatchObject({ converted: 2, stored: 2, changed: true });
    rmSync(path.join(home, 'cache'), { recursive: true });
    expect(await run()).toMatchObject({ converted: 0, stored: 0, changed: false });
    cpSync(wide, at('cover.jpg'));
    const recovered = await run();
    expect(recovered).toMatchObject({ converted: 2, stored: 2, changed: true });
    expect(await run()).toMatchObject({ converted: 0, stored: 0, changed: false });
    // Without the image, the first MP3s come back: made again, since the cache is gone, but not uploaded again.
    rmSync(at('cover.jpg'));
    expect(await run()).toMatchObject({
      converted: 2,
      stored: 0,
      changed: true,
      manifest: { tracks: manifest.tracks },
    });

    // One MP3 is gone from the server too: that one is made and uploaded again, with the same bytes.
    const [gone] = manifest.tracks;
    rmSync(onServer(blobKey(gone?.sha256 ?? '')));
    rmSync(path.join(home, 'cache'), { recursive: true });
    expect(await run()).toMatchObject({ converted: 1, stored: 1, changed: false });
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

  test('a config file with a typing mistake is refused without quoting it', async () => {
    makeAudio(at('a.wav'));
    writeFileSync(config, '{ "adminKey": "the-secret-key" "server": 1 }');
    const failed = await run().catch((error: Error) => error);
    expect(String(failed)).toMatch(/Cannot use the config file .*: it is not valid JSON$/);
    expect(String(failed)).not.toContain('the-secret');
  });
});

describe('the command, with a server', () => {
  const main = fileURLToPath(new URL('../src/main.ts', import.meta.url));
  // Not spawnSync: the server is in this process and has to answer meanwhile.
  const command =
    (env = process.env) =>
    async (...args: string[]) => {
      const all = [main, ...args, '--config', config];
      const running = promisify(execFile)(process.execPath, all, { env });
      const { stdout, stderr } = await running.catch((error) => error);
      expect(stdout + stderr).not.toContain(adminKey);
      return { stdout, stderr, status: running.child.exitCode };
    };
  const lazylocal = Object.assign(command(), { with: command });

  test('send, link, links and revoke say what they did, and never show the admin key', async () => {
    makeAudio(at('a.wav'), { tags: { title: 'Song', artist: 'Band' } });
    const sent = await lazylocal('send', folder);
    expect(sent).toMatchObject({ status: 0, stderr: '' });
    const address = `${served.url}/p/pk_[0-9a-z]{8}#t=[\\w-]{43}`;
    expect(sent.stdout).toMatch(
      new RegExp(
        `^Converted a\\.wav\\nUploaded Band - Song\\.mp3\\n.*tracks: 1, converted: 1\\nUpdated the pack on ${served.url}, revision 1, uploaded: 1\\n\\nShare link, shown only this once:\\n${address}\\n$`,
      ),
    );
    const again = await lazylocal('send', folder);
    expect(again.stdout).toMatch(/No change to the pack on .*, uploaded: 0\nLinks: 1\. /);

    const made = await lazylocal('link', folder, '--label', 'sis', '--days', '7');
    expect(made.stdout).toMatch(new RegExp(`^lk_2, shown only this once:\\n${address}\\n$`));
    const unnamed = await lazylocal('link', folder);
    expect(unnamed.stdout).toMatch(/^lk_3, /);
    expect((await lazylocal('revoke', folder, 'lk_1')).stdout).toBe('lk_1 no longer works.\n');
    const listed = await lazylocal('links', folder);
    expect(listed.stdout).toMatch(
      /^lk_1 {2}revoked .* First link\nlk_2 {2}active until .* sis\nlk_3 {2}active, .* Link of \d{4}-\d\d-\d\d\n$/,
    );

    const missing = await lazylocal('revoke', folder, 'lk_9');
    expect(missing).toMatchObject({ status: 1, stdout: '' });
    expect(missing.stderr).toMatch(/^The pack has no link lk_9/);

    // A share link in place of the folder or the id, or in a label, is refused without repeating its secret.
    const link = sent.stdout.trim().split('\n').pop() ?? '';
    const { token = 'no token', packId = '' } = parseShareLink(link) ?? {};
    const kept = readFileSync(onServer(linksKey(packId)), 'utf8');
    for (const args of [
      ['links', link],
      ['revoke', folder, link],
      ['send', link],
      ['link', folder, '--label', link],
      ['link', folder, `--label=${link}`],
      ['links', folder, `--${link}`],
    ]) {
      const refused = await lazylocal(...args);
      expect(refused.status, args.join(' ').replace(token, '…')).toBe(2);
      expect(refused.stderr).toMatch(/^That is a share link/);
      expect(refused.stdout + refused.stderr).not.toContain(token);
    }
    expect(readFileSync(onServer(linksKey(packId)), 'utf8')).toBe(kept);
    // A label that only looks a little like one is a label.
    expect((await lazylocal('link', folder, '--label', 'mix#t=30')).stdout).toMatch(/^lk_4, /);
  });

  test('a proxy from the environment does not get the admin key', async () => {
    makeAudio(at('a.wav'));
    await run();
    let asked = 0;
    const proxy = createServer((_, response) => {
      asked++;
      response.writeHead(502).end();
    });
    // How a proxy is asked for a tunnel, which is what `fetch` wants from it.
    proxy.on('connect', (_, socket) => {
      asked++;
      socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
    });
    await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
    const { port } = proxy.address() as AddressInfo;
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const name of Object.keys(env)) {
      if (/^(https?_proxy|no_proxy|node_use_env_proxy)$/i.test(name)) delete env[name];
    }
    const address = `http://127.0.0.1:${port}`;
    // With Node's own proxy support switched on, with only the variable set, and with the variable in another case,
    // which is the same variable on Windows.
    for (const more of [
      { NODE_USE_ENV_PROXY: '1', HTTP_PROXY: address },
      { HTTP_PROXY: address },
      { NODE_USE_ENV_PROXY: '1', Http_Proxy: address },
    ]) {
      const listed = await lazylocal.with({ ...env, ...more })('links', folder);
      expect(listed).toMatchObject({ status: 0, stderr: '' });
      expect(listed.stdout).toMatch(/^lk_1 /);
    }
    await new Promise((resolve) => proxy.close(resolve));
    expect(asked).toBe(0);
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

    // A share link where the id belongs: its secret is not sent to the server and not repeated.
    const before = readFileSync(onServer(linksKey(manifest.packId)), 'utf8');
    for (const wrong of [made.url, '../x', 'lk_2/../lk_2', 'LK_2']) {
      const failed = await revokeLink(config, folder, wrong).catch((error: Error) => error);
      expect(String(failed)).toBe(
        'Error: A link id looks like lk_1. `lazylocal links` lists the ids of a pack',
      );
    }
    expect(readFileSync(onServer(linksKey(manifest.packId)), 'utf8')).toBe(before);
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
    await expect(revokeLink(config, folder, 'lk_1')).rejects.toThrow(/Send its folder/);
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

  test('a track that cannot be read is a server fault, not a broken connection', async () => {
    makeAudio(at('a.wav'));
    const { manifest, links } = await run();
    const [track] = manifest.tracks;
    const file = onServer(blobKey(track?.sha256 ?? ''));
    rmSync(file);
    mkdirSync(file);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const address = `${served.url}/api/v1/packs/${manifest.packId}/tracks/${track?.sha256}`;
    const token = parseShareLink(links?.created ?? '')?.token;
    const response = await fetch(address, { headers: { Authorization: `Bearer ${token}` } });
    expect(response.status).toBe(500);
    expect(errors).toHaveBeenCalledOnce();
    expect(JSON.stringify(errors.mock.calls)).not.toContain(token);
    errors.mockRestore();
  });

  test('a port that is taken', async () => {
    const port = Number(new URL(served.url).port);
    await expect(serve(config, port)).rejects.toThrow(`Port ${port} is in use`);
  });

  test('an admin key that is already there is kept, and the file is not written', async () => {
    const before = readFileSync(config, 'utf8');
    const second = await serve(config, 0);
    expect(second.isNewAdminKey).toBe(false);
    expect(readFileSync(config, 'utf8')).toBe(before);
    // It works with that key: this send goes to the second server.
    setConfig({ server: second.url, adminKey });
    makeAudio(at('a.wav'));
    expect(await run()).toMatchObject({ stored: 1, place: second.url });
    await second.close();
  });
});

test('after a failure, no new work is started and nothing is left running', async () => {
  const started: number[] = [];
  let running = 0;
  const work = async (item: number) => {
    started.push(item);
    running++;
    await new Promise((resolve) => setTimeout(resolve, item === 2 ? 5 : 30));
    running--;
    if (item === 2) throw new Error('item 2 failed');
  };
  await expect(mapLimit([1, 2, 3, 4, 5, 6, 7], 3, work)).rejects.toThrow('item 2 failed');
  expect(running).toBe(0);
  expect(started).toEqual([1, 2, 3]);
});

describe('a server with a problem', () => {
  /** A server that gives each of these answers once, then 200. */
  async function failing(statuses: number[]) {
    const seen: (string | undefined)[] = [];
    const names = new Set<string | undefined>();
    const server = createServer((incoming, response) => {
      seen.push(incoming.headers.authorization);
      names.add(incoming.headers['user-agent']);
      response.writeHead(statuses.shift() ?? 200, { Location: '/elsewhere' }).end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const remote = new Remote(`http://127.0.0.1:${port}`, 'the-key', [0, 0]);
    return { remote, seen, names, close: () => new Promise((resolve) => server.close(resolve)) };
  }
  const hash = '0'.repeat(64);

  test('every request says which program it comes from', async () => {
    const { remote, seen, names, close } = await failing([200, 404, 204, 204, 404, 404, 204]);
    await remote.hasBlob(hash);
    await remote.getManifest('pk_00000000');
    await remote.putBlob(hash, import.meta.filename);
    await remote.putManifest({ packId: 'pk_00000000' } as Manifest);
    const link = { label: 'x', expiresAt: null };
    await expect(remote.createLink('pk_00000000', link)).rejects.toThrow('has no pack');
    await expect(remote.listLinks('pk_00000000')).rejects.toThrow('has no pack');
    await remote.revokeLink('pk_00000000', 'lk_1');
    expect(seen).toHaveLength(7);
    expect([...names]).toEqual(['lazylocal']);
    await close();
  });

  test('a link is asked for once, so that none is made twice', async () => {
    const once = await failing([500]);
    const link = { label: 'x', expiresAt: null };
    await expect(once.remote.createLink('pk_00000000', link)).rejects.toThrow(
      /answered 500 to POST .*\. The link may have been made all the same: look at `lazylocal links`/,
    );
    expect(once.seen).toHaveLength(1);
    await once.close();

    // The link is made, and the answer with its address breaks off half-way.
    const cut = createServer((_, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': 500 });
      response.write('{"id":"lk_1","url":"http://127.0.0.1/p/pk_00000000#t=', () =>
        response.destroy(),
      );
    });
    await new Promise<void>((resolve) => cut.listen(0, '127.0.0.1', resolve));
    const broken = new Remote(`http://127.0.0.1:${(cut.address() as AddressInfo).port}`, 'the-key');
    await expect(broken.createLink('pk_00000000', link)).rejects.toThrow(
      /made a link, but its answer broke off, so the link's address is lost\. `lazylocal links` shows it/,
    );
    await new Promise((resolve) => cut.close(resolve));

    // A refusal is certain: no link was made, so nothing points to `lazylocal links`.
    const refusing = await failing([401]);
    const refused = await refusing.remote.createLink('pk_00000000', link).catch(String);
    expect(refused).toMatch(/refused the admin key\. Check "adminKey" in the config file$/);
    await refusing.close();
  });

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
