import {
  type ErrorCode,
  ErrorResponseSchema,
  GetManifestResponseSchema,
  GetSavedResponseSchema,
  type Manifest,
  type PostSavedRequest,
  type SavedTracks,
  type ShareLink,
  type Track,
} from '@lazylocal/contracts';

/** `damaged`: the bytes do not match the track's SHA-256. `unexpected`: anything the contract has no code for. */
export type Problem = ErrorCode | 'no_network' | 'damaged' | 'unexpected';

class ApiError extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem);
    this.problem = problem;
  }
}

export const problemOf = (error: unknown): Problem =>
  error instanceof ApiError ? error.problem : 'unexpected';

/** The waits between automatic tries. After the last try, the recipient gets a button. */
const RETRY_WAITS_MS = [1000, 3000];
const WORTH_RETRYING: Problem[] = ['no_network', 'damaged', 'unexpected'];
/** A download that receives nothing for this long counts as a dropped connection. */
const STALL_MS = 30_000;

/** `signal` says that the link is dead: then nothing is tried, or tried again. */
async function withRetries<T>(attempt: () => Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw new ApiError('unexpected');
  for (const wait of RETRY_WAITS_MS) {
    try {
      return await attempt();
    } catch (error) {
      if (signal.aborted || !WORTH_RETRYING.includes(problemOf(error))) throw error;
      await pause(wait, signal);
      if (signal.aborted) throw error;
    }
  }
  return attempt();
}

/** `signal` ends it early. */
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const end = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', end);
      resolve();
    };
    const timer = setTimeout(end, ms);
    signal.addEventListener('abort', end);
  });

export class Api {
  readonly #link: ShareLink;

  constructor(link: ShareLink) {
    this.#link = link;
  }

  getManifest(signal: AbortSignal): Promise<Manifest> {
    return withRetries(async () => {
      const body = GetManifestResponseSchema.safeParse(await json(await this.#request('manifest')));
      if (!body.success) throw new ApiError('unexpected');
      return body.data;
    }, signal);
  }

  getSaved(signal: AbortSignal): Promise<SavedTracks> {
    return withRetries(async () => {
      const body = GetSavedResponseSchema.safeParse(await json(await this.#request('saved')));
      if (!body.success) throw new ApiError('unexpected');
      return body.data.saved;
    }, signal);
  }

  async postSaved(sha256: string[], signal: AbortSignal): Promise<void> {
    const body: PostSavedRequest = { sha256 };
    await withRetries(
      () =>
        this.#request('saved', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          // Lets the request finish if the recipient leaves for Spotify right after saving.
          keepalive: true,
        }),
      signal,
    );
  }

  /** The finished file, checked against its hash, ready for the share sheet. `signal` ends it, retries included. */
  getTrack(
    track: Track,
    onProgress: (receivedBytes: number) => void,
    signal: AbortSignal,
  ): Promise<File> {
    return withRetries(async () => {
      onProgress(0);
      const chunks = await this.#download(`tracks/${track.sha256}`, onProgress, signal);
      const file = new File(chunks, track.filename, { type: 'audio/mpeg' });
      const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      if (toHex(digest) !== track.sha256) throw new ApiError('damaged');
      return file;
    }, signal);
  }

  /** One try. A stall ends the request too, so that it does not go on beside the next try. */
  async #download(
    path: string,
    onProgress: (receivedBytes: number) => void,
    signal: AbortSignal,
  ): Promise<BlobPart[]> {
    // Two reasons to end one request. `AbortSignal.any` would join them, but needs iOS 17.4.
    const request = new AbortController();
    const end = () => request.abort();
    signal.addEventListener('abort', end);
    let stall = setTimeout(end, STALL_MS);
    try {
      const response = await this.#request(path, { signal: request.signal });
      return await readChunks(response, (receivedBytes) => {
        // Every part starts the time again: a slow download is not a stalled one.
        clearTimeout(stall);
        stall = setTimeout(end, STALL_MS);
        onProgress(receivedBytes);
      });
    } finally {
      clearTimeout(stall);
      signal.removeEventListener('abort', end);
    }
  }

  async #request(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${this.#link.token}`);
    let response: Response;
    try {
      const url = `/api/v1/packs/${this.#link.packId}/${path}`;
      response = await fetch(url, { ...init, headers, cache: 'no-store' });
    } catch {
      throw new ApiError('no_network');
    }
    if (response.ok) return response;
    const body = ErrorResponseSchema.safeParse(await json(response));
    throw new ApiError(body.success ? body.data.error.code : 'unexpected');
  }
}

/** The parsed body, or `null` when it is not JSON: a server fault is plain text. */
const json = (response: Response): Promise<unknown> => response.json().catch(() => null);

async function readChunks(
  response: Response,
  onProgress: (receivedBytes: number) => void,
): Promise<BlobPart[]> {
  const chunks: BlobPart[] = [];
  const reader = response.body?.getReader();
  if (!reader) return chunks;
  let received = 0;
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      chunks.push(part.value);
      received += part.value.length;
      onProgress(received);
    }
  } catch {
    throw new ApiError('no_network'); // the connection dropped or stalled half-way
  }
  return chunks;
}

const toHex = (buffer: ArrayBuffer): string =>
  Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
