import { type Manifest, SHARE_BATCH_SIZE, type Track } from '@lazylocal/contracts';
import { type Api, type Problem, problemOf } from './api.ts';

const PARALLEL_DOWNLOADS = 3;
const LINK_PROBLEMS: Problem[] = ['invalid_token', 'link_revoked', 'link_expired'];

/** One track of the current batch. It has a file once that is downloaded and checked. */
export interface Song {
  track: Track;
  state: 'waiting' | 'downloading' | 'ready' | 'failed';
  receivedBytes: number;
  file: File | null;
}

/**
 * Brings the new tracks to the phone, one batch at a time: download, wait for the tap, share, record.
 * It calls `changed` after every change; the view reads the fields and never writes them.
 */
export class Delivery {
  screen: 'loading' | 'empty' | 'pack' | Problem = 'loading';
  phase: 'downloading' | 'ready' | 'sharing' | 'finished' = 'downloading';
  manifest: Manifest | null = null;
  batch: Song[] = [];
  shareProblem: 'cancelled' | 'failed' | null = null;
  /** The share worked, but the server could not be told. */
  recordFailed = false;
  sharedCount = 0;

  readonly #api: Api;
  readonly #changed: () => void;
  readonly #saved = new Set<string>();
  readonly #resend = new Set<string>();
  readonly #unrecorded = new Set<string>();
  /** Failed to download: left alone until the recipient asks to try again, */
  readonly #skipped = new Set<string>();
  /** and from then on last in line, so that a broken track cannot hold up the others. */
  readonly #lastInLine = new Set<string>();
  #recording = false;

  constructor(api: Api, changed: () => void) {
    this.#api = api;
    this.#changed = changed;
  }

  // --- What the view shows ---

  /** Tracks still to save, in the order they are offered. */
  pending(): Track[] {
    const tracks = (this.manifest?.tracks ?? []).filter(
      ({ sha256 }) => !this.#saved.has(sha256) || this.#resend.has(sha256),
    );
    const isLast = ({ sha256 }: Track) => this.#lastInLine.has(sha256);
    return [...tracks.filter((track) => !isLast(track)), ...tracks.filter(isLast)];
  }

  saved(): Track[] {
    return (this.manifest?.tracks ?? []).filter(
      ({ sha256 }) => this.#saved.has(sha256) && !this.#resend.has(sha256),
    );
  }

  isSkipped(track: Track): boolean {
    return this.#skipped.has(track.sha256);
  }

  // --- What the recipient does ---

  async load(): Promise<void> {
    this.screen = 'loading';
    this.batch = [];
    this.#changed();
    try {
      const [manifest, saved] = await Promise.all([this.#api.getManifest(), this.#api.getSaved()]);
      this.manifest = manifest;
      // Only ever add: a track whose share worked stays saved, even if the server does not know yet.
      for (const sha256 of Object.keys(saved)) this.#saved.add(sha256);
    } catch (error) {
      this.screen = problemOf(error);
      this.#changed();
      return;
    }
    this.#skipped.clear();
    this.screen = this.manifest.tracks.length > 0 ? 'pack' : 'empty';
    await this.#nextBatch();
  }

  /** The tap. `navigator.share` comes before any `await`: iOS refuses it otherwise. */
  async share(): Promise<void> {
    if (this.phase !== 'ready') return;
    this.shareProblem = null;
    try {
      const shared = navigator.share({ files: this.batch.flatMap((song) => song.file ?? []) });
      this.phase = 'sharing';
      this.#changed();
      await shared;
    } catch (error) {
      const cancelled = error instanceof DOMException && error.name === 'AbortError';
      this.shareProblem = cancelled ? 'cancelled' : 'failed';
      this.phase = 'ready';
      this.#changed();
      return;
    }
    for (const { file, track } of this.batch) {
      if (file) {
        this.#saved.add(track.sha256);
        this.#resend.delete(track.sha256);
        this.#unrecorded.add(track.sha256);
        this.sharedCount += 1;
      } else {
        this.#skipped.add(track.sha256);
        this.#lastInLine.add(track.sha256);
      }
    }
    void this.recordSaved();
    await this.#nextBatch();
  }

  /** Keeps the files that are ready. With none, it starts over from a fresh manifest. */
  async retry(): Promise<void> {
    if (this.batch.some((song) => song.file)) {
      await this.#download();
      return;
    }
    for (const { track } of this.batch) this.#lastInLine.add(track.sha256);
    await this.load();
  }

  sendAgain(sha256: string): void {
    this.#resend.add(sha256);
    this.#changed();
    // Otherwise it is picked up after the current batch.
    if (this.phase === 'finished') void this.#nextBatch();
  }

  /** Tells the server what was saved. Never shares anything again. */
  async recordSaved(): Promise<void> {
    if (this.#recording) return; // the loop below picks up tracks added meanwhile
    this.#recording = true;
    this.recordFailed = false;
    this.#changed();
    let reloaded = false;
    try {
      while (this.#unrecorded.size > 0) {
        const hashes = [...this.#unrecorded];
        try {
          await this.#api.postSaved(hashes);
          for (const sha256 of hashes) this.#unrecorded.delete(sha256);
        } catch (error) {
          if (problemOf(error) !== 'not_in_pack' || reloaded) throw error;
          reloaded = true;
          await this.#forgetRemovedTracks();
        }
      }
    } catch (error) {
      this.recordFailed = true;
      this.#stopIfLinkIsDead(problemOf(error));
    }
    this.#recording = false;
    this.#changed();
  }

  // --- Steps ---

  async #nextBatch(): Promise<void> {
    this.batch = this.pending()
      .filter((track) => !this.isSkipped(track))
      .slice(0, SHARE_BATCH_SIZE)
      .map((track) => ({ track, state: 'waiting', receivedBytes: 0, file: null }));
    this.phase = 'finished';
    if (this.batch.length > 0) await this.#download();
    else this.#changed();
  }

  async #download(): Promise<void> {
    this.phase = 'downloading';
    this.shareProblem = null;
    const queue = this.batch.filter((song) => !song.file);
    const worker = async () => {
      for (let song = queue.shift(); song; song = queue.shift()) await this.#downloadSong(song);
    };
    await Promise.all(Array.from({ length: PARALLEL_DOWNLOADS }, worker));
    this.phase = 'ready';
    this.#changed();
  }

  async #downloadSong(song: Song): Promise<void> {
    song.state = 'downloading';
    this.#changed();
    try {
      song.file = await this.#api.getTrack(song.track, (receivedBytes) => {
        song.receivedBytes = receivedBytes;
        this.#changed();
      });
      song.state = 'ready';
    } catch (error) {
      song.state = 'failed';
      this.#stopIfLinkIsDead(problemOf(error));
    }
    this.#changed();
  }

  async #forgetRemovedTracks(): Promise<void> {
    this.manifest = await this.#api.getManifest();
    const inPack = new Set(this.manifest.tracks.map((track) => track.sha256));
    for (const sha256 of this.#unrecorded) {
      if (!inPack.has(sha256)) this.#unrecorded.delete(sha256);
    }
  }

  #stopIfLinkIsDead(problem: Problem): void {
    if (LINK_PROBLEMS.includes(problem)) this.screen = problem;
  }
}
