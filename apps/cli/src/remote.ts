import { openAsBlob } from 'node:fs';
import * as http from 'node:http';
import {
  type CreateLinkRequest,
  type CreateLinkResponse,
  CreateLinkResponseSchema,
  GetManifestResponseSchema,
  type ListLinksResponse,
  ListLinksResponseSchema,
  type Manifest,
} from '@lazylocal/contracts';
import type { Config } from './config.ts';

/** The waits between tries when the server cannot be reached or answers with a fault of its own. */
const RETRY_WAITS_MS = [1000, 3000];

type Body = () => Promise<Blob | string>;

/** A failure after which the server may all the same have done what was asked. */
class Unsure extends Error {}

/** The sender's side of the admin API (docs/plan.md, API). The admin key goes nowhere but the Authorization header. */
export class Remote {
  readonly origin: string;
  readonly #adminKey: string;
  readonly #waits: number[];

  constructor(origin: string, adminKey: string, waits = RETRY_WAITS_MS) {
    this.origin = origin;
    // Plain http is this computer only. A proxy from the environment would get the admin key as plain text, so this
    // process, which talks to nothing else, uses none.
    if (origin.startsWith('http:')) {
      // Without it, the proxy could not be switched off: better no request than that one.
      if (!http.setGlobalProxyFromEnv)
        throw new Error('A plain http server needs Node 24.14 or newer');
      // The setting counts only if it names a proxy, and the environment's own name for one can be in any case on
      // Windows. So it names one that nothing listens on, and lets every host past it.
      http.setGlobalProxyFromEnv({ http_proxy: 'http://127.0.0.1:9', no_proxy: '*' });
    }
    this.#adminKey = adminKey;
    this.#waits = waits;
  }

  async hasBlob(sha256: string): Promise<boolean> {
    const response = await this.#request('HEAD', `/blobs/${sha256}`, [200, 404]);
    return response.status === 200;
  }

  /** `file` must be the finished MP3 with this hash: the server checks it. */
  async putBlob(sha256: string, file: string): Promise<void> {
    // A blob has a known length, which the server needs. It is opened again for each try.
    await this.#request('PUT', `/blobs/${sha256}`, [204], () => openAsBlob(file));
  }

  async getManifest(packId: string): Promise<Manifest | undefined> {
    const response = await this.#request('GET', `/packs/${packId}/manifest`, [200, 404]);
    if (response.status === 404) return undefined;
    return GetManifestResponseSchema.parse(await response.json());
  }

  async putManifest(manifest: Manifest): Promise<void> {
    const text = JSON.stringify(manifest);
    await this.#request('PUT', `/packs/${manifest.packId}/manifest`, [204], async () => text);
  }

  async listLinks(packId: string): Promise<ListLinksResponse['links']> {
    const response = await this.#request('GET', `/packs/${packId}/links`, [200, 404]);
    if (response.status === 404) throw this.#noPack(packId);
    return ListLinksResponseSchema.parse(await response.json()).links;
  }

  async createLink(packId: string, link: CreateLinkRequest): Promise<CreateLinkResponse> {
    const text = JSON.stringify(link);
    // One try: a second one could leave a link whose address nobody saw.
    const path = `/packs/${packId}/links`;
    const response = await this.#request('POST', path, [200, 404], async () => text, []).catch(
      (error) => {
        if (!(error instanceof Unsure)) throw error;
        const hint = 'The link may have been made all the same: look at `lazylocal links` first';
        throw new Error(`${error.message}. ${hint}`, { cause: error });
      },
    );
    if (response.status === 404) throw this.#noPack(packId);
    try {
      return CreateLinkResponseSchema.parse(await response.json());
    } catch (cause) {
      // The address is only in this answer, and the server keeps no copy of it.
      const lost = `${this.origin} made a link, but its answer broke off, so the link's address is lost`;
      const hint = '`lazylocal links` shows it: revoke it and make a new one';
      throw new Error(`${lost}. ${hint}`, { cause });
    }
  }

  /** False when the pack has no such link. */
  async revokeLink(packId: string, linkId: string): Promise<boolean> {
    const path = `/packs/${packId}/links/${linkId}`;
    return (await this.#request('DELETE', path, [204, 404])).status === 204;
  }

  #noPack(packId: string): Error {
    return new Error(`${this.origin} has no pack ${packId} yet. Send its folder first`);
  }

  async #request(
    method: string,
    path: string,
    expected: number[],
    body?: Body,
    waits = this.#waits,
  ): Promise<Response> {
    const url = `${this.origin}/api/v1/admin${path}`;
    const what = `${method} ${url}`;
    for (let attempt = 0; ; attempt++) {
      const isLast = attempt === waits.length;
      let response: Response;
      try {
        response = await fetch(url, {
          method,
          // Cloudflare checks every request to workers.dev, and refuses some programs' default name.
          headers: { Authorization: `Bearer ${this.#adminKey}`, 'User-Agent': 'lazylocal' },
          body: body ? await body() : null,
          // Followed, a redirect could take the key to another host.
          redirect: 'manual',
        });
      } catch (cause) {
        if (!isLast) {
          await pause(waits[attempt]);
          continue;
        }
        const hint = 'Check "server" in the config file, and that it is running';
        throw new Unsure(`Cannot reach ${this.origin}. ${hint}`, { cause });
      }
      if (expected.includes(response.status)) return response;
      // Nothing reads these answers, so the connection is given back.
      await response.body?.cancel();
      if (response.status === 401) {
        throw new Error(
          `${this.origin} refused the admin key. Check "adminKey" in the config file`,
        );
      }
      const answered = `${this.origin} answered ${response.status} to ${what}`;
      if (response.status < 500) throw new Error(answered);
      if (isLast) throw new Unsure(answered);
      await pause(waits[attempt]);
    }
  }
}

const pause = (wait = 0) => new Promise((resolve) => setTimeout(resolve, wait));

/** The server the config names, or `undefined` when it names none. */
export function remoteOf(config: Config, configFile: string): Remote | undefined {
  if (config.server === null) return undefined;
  if (config.adminKey === null) {
    throw new Error(`"server" is set in ${configFile}, but "adminKey" is not`);
  }
  return new Remote(config.server, config.adminKey);
}
