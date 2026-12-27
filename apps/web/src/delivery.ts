import type { Manifest, Track } from '@lazylocal/contracts';
import { type Api, type Problem, problemOf } from './api.ts';
import type { Give, HandOver } from './hand-over.ts';

const PARALLEL_DOWNLOADS = 3;
/** Browsers refuse a `keepalive` request of more than 64 KiB, and a hash takes 67 bytes. */
const HASHES_PER_POST = 500;
const LINK_PROBLEMS: Problem[] = ['invalid_token', 'link_revoked', 'link_expired'];

/** One track of the current batch. It has a file once that is downloaded and checked. */
export interface Song {
  track: Track;
  state: 'waiting' | 'downloading' | 'ready' | 'failed';
  receivedBytes: number;
  file: File | null;
}

/**
 * Brings the new tracks to the phone or computer, one batch at a time: download, wait for the tap, share, record.
 * "Share" is what `HandOver` does: the share sheet on a phone, one ZIP file on a computer.
 * It calls `changed` after every change; the view reads the fields and never writes them.
 */
export class Delivery {
  screen: 'loading' | 'empty' | 'pack' | Problem = 'loading';
  phase: 'downloading' | 'ready' | 'sharing' | 'finished' = 'downloading';
  manifest: Manifest | null = null;
  batch: Song[] = [];
  /** The part of the batch that this download is for: a second try leaves out what is ready. */
  downloading: Track[] = []; // not the songs: those would keep their files in memory
  shareProblem: 'cancelled' | 'failed' | null = null;
  /**
   * In a row, over a new download too. Some browsers offer to share files and then refuse every time, and one with
   * nothing to share to reports the same as a recipient who closed the sheet.
   */
  sharesWithoutSuccess = 0;
  /** The share worked, but the server could not be told. */
  recordFailed = false;
  sharedCount = 0;
  /** Goes up with every tap on Save, to tell one open share sheet from the next. */
  shareCount = 0;

  readonly #api: Api;
  readonly #handOver: HandOver;
  readonly #changed: () => void;
  readonly #saved = new Set<string>();
  readonly #resend = new Set<string>();
  readonly #unrecorded = new Set<string>();
  /** Failed to download: left alone until the recipient asks to try again, */
  readonly #skipped = new Set<string>();
  /** and from then on last in line, the latest failure at the very end, so that it cannot hold up the others. */
  readonly #lastInLine = new Set<string>();
  #recording: Promise<void> | null = null;
  /** For the files of this batch. `null` while there is nothing to give. */
  #give: Give | null = null;
  /** Ends the downloads, and every wait before another try, once the link is dead. */
  readonly #stop = new AbortController();

  constructor(api: Api, handOver: HandOver, changed: () => void) {
    this.#api = api;
    this.#handOver = handOver;
    this.#changed = changed;
  }

  // --- What the view shows ---

  /** Tracks still to save, in the order they are offered. */
  pending(): Track[] {
    const tracks = (this.manifest?.tracks ?? []).filter(
      ({ sha256 }) => !this.#saved.has(sha256) || this.#resend.has(sha256),
    );
    // Tracks that never failed are not in the line: -1, so they come first, in the manifest's order.
    const line = [...this.#lastInLine];
    return tracks.sort((a, b) => line.indexOf(a.sha256) - line.indexOf(b.sha256));
  }

  saved(): Track[] {
    return (this.manifest?.tracks ?? []).filter(
      ({ sha256 }) => this.#saved.has(sha256) && !this.#resend.has(sha256),
    );
  }

  /** With this link, on any visit: whoever has saved once knows the way to the folder. */
  hasSaved(): boolean {
    return this.#saved.size > 0;
  }

  isSkipped(track: Track): boolean {
    return this.#skipped.has(track.sha256);
  }

  /** Whether a tap has something to give. */
  canGive(): boolean {
    return this.phase === 'ready' && this.#give !== null;
  }

  /** False while a share that worked still has to reach the server. */
  isRecorded(): boolean {
    return this.#unrecorded.size === 0;
  }

  // --- What the recipient does ---

  async load(): Promise<void> {
    this.screen = 'loading';
    this.batch = [];
    this.#changed();
    try {
      const { signal } = this.#stop;
      const [manifest, saved] = await Promise.all([
        this.#api.getManifest(signal),
        this.#api.getSaved(signal),
      ]);
      if (this.#isLinkDead()) return; // found out by recordSaved meanwhile
      this.manifest = manifest;
      // Only ever add: a track whose share worked stays saved, even if the server does not know yet.
      for (const sha256 of Object.keys(saved)) this.#saved.add(sha256);
    } catch (error) {
      if (this.#isLinkDead()) return; // that screen says more than this error
      this.screen = problemOf(error);
      this.#stopIfLinkIsDead(this.screen);
      this.#changed();
      return;
    }
    this.#skipped.clear();
    this.screen = this.manifest.tracks.length > 0 ? 'pack' : 'empty';
    await this.#nextBatch();
  }

  /** The tap. Giving comes before any `await`: iOS refuses the share sheet otherwise. */
  async share(): Promise<void> {
    if (this.phase !== 'ready' || !this.#give) return;
    this.shareProblem = null;
    try {
      const shared = this.#give();
      this.phase = 'sharing';
      this.shareCount += 1;
      this.#changed();
      await shared;
    } catch (error) {
      const cancelled = error instanceof DOMException && error.name === 'AbortError';
      this.shareProblem = cancelled ? 'cancelled' : 'failed';
      this.sharesWithoutSuccess += 1;
      this.phase = 'ready';
      this.#changed();
      return;
    }
    this.sharesWithoutSuccess = 0;
    for (const { file, track } of this.batch) {
      if (file) {
        this.#saved.add(track.sha256);
        this.#resend.delete(track.sha256);
        this.#unrecorded.add(track.sha256);
        this.sharedCount += 1;
      } else {
        this.#skipped.add(track.sha256);
        this.#moveToEndOfLine(track);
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
    for (const { track } of this.batch) this.#moveToEndOfLine(track);
    await this.load();
  }

  sendAgain(tracks: string[]): void {
    for (const sha256 of tracks) this.#resend.add(sha256);
    this.#changed();
    // Otherwise they are picked up after the current batch.
    if (this.phase === 'finished') void this.#nextBatch();
  }

  /** Tells the server what was saved. Never shares anything again. */
  async recordSaved(): Promise<void> {
    this.#changed();
    if (this.isRecorded()) return;
    this.#recording ??= this.#record();
    await this.#recording;
  }

  // --- Steps ---

  async #record(): Promise<void> {
    this.recordFailed = false;
    let reloaded = false;
    try {
      // Also picks up tracks that are shared meanwhile.
      while (!this.isRecorded()) {
        const hashes = [...this.#unrecorded].slice(0, HASHES_PER_POST);
        try {
          await this.#api.postSaved(hashes, this.#stop.signal);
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
    this.#recording = null;
    this.#changed();
  }

  async #nextBatch(): Promise<void> {
    if (this.#isLinkDead()) return;
    const line = this.pending().filter((track) => !this.isSkipped(track));
    this.batch = this.#handOver
      .batchOf(line)
      .map((track) => ({ track, state: 'waiting', receivedBytes: 0, file: null }));
    this.phase = 'finished';
    if (this.batch.length > 0) await this.#download();
    else this.#changed();
  }

  async #download(): Promise<void> {
    this.phase = 'downloading';
    this.shareProblem = null;
    this.#give = null;
    const queue = this.batch.filter((song) => !song.file);
    this.downloading = queue.map((song) => song.track);
    const worker = async () => {
      for (let song = queue.shift(); song; song = queue.shift()) {
        await this.#downloadSong(song);
        if (this.#isLinkDead()) return;
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_DOWNLOADS }, worker));
    if (this.#isLinkDead()) return;
    await this.#prepare();
    if (this.#isLinkDead()) return;
    this.phase = 'ready';
    this.#changed();
  }

  /** If it fails, for want of memory, `retry` tries it again: the tap itself may not wait for it. */
  async #prepare(): Promise<void> {
    const files = this.batch.flatMap((song) => song.file ?? []);
    if (files.length === 0) return;
    try {
      const give = await this.#handOver.prepare(files, this.manifest?.title ?? '');
      if (!this.#isLinkDead()) this.#give = give;
    } catch {
      this.shareProblem = 'failed';
    }
  }

  async #downloadSong(song: Song): Promise<void> {
    song.state = 'downloading';
    this.#changed();
    try {
      const onProgress = (receivedBytes: number) => {
        song.receivedBytes = receivedBytes;
        this.#changed();
      };
      song.file = await this.#api.getTrack(song.track, onProgress, this.#stop.signal);
      song.state = 'ready';
    } catch (error) {
      song.state = 'failed';
      this.#stopIfLinkIsDead(problemOf(error));
    }
    this.#changed();
  }

  /** The page's own list stays as it is until the next load: a batch may be on its way. */
  async #forgetRemovedTracks(): Promise<void> {
    const { tracks } = await this.#api.getManifest(this.#stop.signal);
    const inPack = new Set(tracks.map((track) => track.sha256));
    for (const sha256 of this.#unrecorded) {
      if (!inPack.has(sha256)) this.#unrecorded.delete(sha256);
    }
  }

  #moveToEndOfLine({ sha256 }: Track): void {
    this.#lastInLine.delete(sha256);
    this.#lastInLine.add(sha256);
  }

  #stopIfLinkIsDead(problem: Problem): void {
    if (!LINK_PROBLEMS.includes(problem)) return;
    this.screen = problem;
    this.batch = []; // lets go of the files
    this.#give = null;
    this.#stop.abort();
  }

  #isLinkDead(): boolean {
    return LINK_PROBLEMS.some((problem) => problem === this.screen);
  }
}
