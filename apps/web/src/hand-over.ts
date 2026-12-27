import { SHARE_BATCH_SIZE, type Track } from '@lazylocal/contracts';
import { zipOf } from './zip.ts';

/** How the songs leave the page. */
export interface HandOver {
  /** The first tracks of the line: those that go together. */
  batchOf(line: Track[]): Track[];
  /** Called inside the tap. Rejects with an AbortError when the recipient cancels. */
  give(files: File[], packTitle: string): Promise<void>;
}

export const shareSheet: HandOver = {
  batchOf: (line) => line.slice(0, SHARE_BATCH_SIZE),
  // Nothing may be awaited before this: iOS refuses it otherwise.
  give: (files) => navigator.share({ files }),
};

/** The browser keeps a batch in memory until it is one file. About 120 songs of 8 MB. */
const ZIP_MAX_BYTES = 1_000_000_000;

let lastUrl: string | null = null;

/** "Gives" means that the browser was told to download it: a page is not told whether that worked. */
export const zipDownload: HandOver = {
  batchOf(line) {
    let size = 0;
    const tooMuch = line.findIndex(({ sizeBytes }, index) => {
      size += sizeBytes;
      return index > 0 && size > ZIP_MAX_BYTES;
    });
    return tooMuch < 0 ? line : line.slice(0, tooMuch);
  },
  async give(files, packTitle) {
    const zip = await zipOf(files);
    // The browser may still be reading the last one until then, and it takes up memory.
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(zip);
    const anchor = document.createElement('a');
    anchor.href = lastUrl;
    anchor.download = `${folderName(packTitle)}.zip`;
    anchor.click();
  },
};

/** Without what Windows does not allow in a name. */
const folderName = (title: string): string =>
  title
    .replace(/[/\\:*?"<>|\p{Cc}]/gu, '')
    .slice(0, 80)
    .replace(/^[. ]+|[. ]+$/g, '') || 'Songs';
