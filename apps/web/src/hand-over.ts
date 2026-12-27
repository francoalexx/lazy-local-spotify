import { SHARE_BATCH_SIZE, type Track } from '@lazylocal/contracts';
import { zipOf } from './zip.ts';

export type Give = () => Promise<void>;

/** How the songs leave the page. */
export interface HandOver {
  /** The first tracks of the line: those that go together. */
  batchOf(line: Track[]): Track[];
  /**
   * Does all that takes time, before the button can be tapped. The answer is for inside the tap: it starts at once, as
   * browsers refuse it later, and rejects with an AbortError when the recipient cancels.
   */
  prepare(files: File[], packTitle: string): Promise<Give>;
}

export const shareSheet: HandOver = {
  batchOf: (line) => line.slice(0, SHARE_BATCH_SIZE),
  prepare: async (files) => () => navigator.share({ files }),
};

/** The browser keeps a batch in memory until it is one file. About 120 songs of 8 MB. */
const ZIP_MAX_BYTES = 1_000_000_000;

/** Long enough for a browser that asks first whether to download it. After that, the ZIP only takes up memory. */
const URL_LASTS_MS = 10 * 60 * 1000;

/** Giving means that the browser is told to download it: a page never hears whether that worked. */
export const zipDownload: HandOver = {
  batchOf(line) {
    let size = 0;
    const tooMuch = line.findIndex(({ sizeBytes }, index) => {
      size += sizeBytes;
      return index > 0 && size > ZIP_MAX_BYTES;
    });
    return tooMuch < 0 ? line : line.slice(0, tooMuch);
  },
  async prepare(files, packTitle) {
    const zip = await zipOf(files);
    return async () => {
      // Only now: an address keeps the ZIP in memory, and this one may never be asked for.
      const url = URL.createObjectURL(zip);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${folderName(packTitle)}.zip`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), URL_LASTS_MS);
    };
  },
};

/** Without what Windows does not allow in a name. */
const folderName = (title: string): string =>
  title
    .replace(/[/\\:*?"<>|\p{Cc}]/gu, '')
    .slice(0, 80)
    .replace(/^[. ]+|[. ]+$/g, '') || 'Songs';
