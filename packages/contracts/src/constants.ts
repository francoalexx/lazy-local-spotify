import type { Id3Version } from './manifest.ts';

// Phase 0 confirmed the ID3 version, art size and batch size (docs/plan.md). Import them; never repeat them.

/** Part of the CLI's cache key. Raise it whenever a change below, or in the ffmpeg commands, changes the output. */
export const PIPELINE_VERSION: number = 1;

/** Constant bitrate for tracks that are re-encoded. A source that is already MP3 keeps its own. */
export const BITRATE_KBPS: number = 320;

export const ID3_VERSION: Id3Version = '2.3';

/** Cover art is scaled down to fit a square with this side, in pixels. */
export const COVER_ART_MAX_PX: number = 600;

/** Files handed to the share sheet per tap. Phase 0 shared 5 on a real iPhone; more is untested. */
export const SHARE_BATCH_SIZE: number = 5;
