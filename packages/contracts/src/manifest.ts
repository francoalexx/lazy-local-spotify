import { FilenameSchema } from './filename.ts';
import { PackIdSchema, Sha256Schema, TimestampSchema } from './formats.ts';
import { z } from './zod.ts';

export const Id3VersionSchema = z.enum(['2.3', '2.4']);
export type Id3Version = z.infer<typeof Id3VersionSchema>;

/** How the tracks were made. It records what was used, so older values stay valid when the constants change. */
export const PipelineSchema = z.strictObject({
  version: z.int().positive(),
  codec: z.literal('mp3'),
  bitrateKbps: z.int().positive(),
  id3: Id3VersionSchema,
});
export type Pipeline = z.infer<typeof PipelineSchema>;

export const TrackSchema = z.strictObject({
  /** Hash of the finished MP3. This is the track's identity in the API and in the saved ledger. */
  sha256: Sha256Schema,
  /** Hash of the sender's original file. */
  sourceSha256: Sha256Schema,
  filename: FilenameSchema,
  title: z.string().min(1),
  artist: z.string().min(1),
  album: z.string().min(1).nullable(),
  trackNumber: z.int().positive().nullable(),
  durationMs: z.int().positive(),
  sizeBytes: z.int().positive(),
  hasCoverArt: z.boolean(),
});
export type Track = z.infer<typeof TrackSchema>;

const allDifferent = (values: string[]): boolean => new Set(values).size === values.length;

/** `packs/<packId>/manifest.json` */
export const ManifestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  packId: PackIdSchema,
  title: z.string().min(1),
  /** Goes up by one each time the track list changes. */
  revision: z.int().positive(),
  generatedAt: TimestampSchema,
  pipeline: PipelineSchema,
  tracks: z
    .array(TrackSchema)
    .refine((tracks) => allDifferent(tracks.map((t) => t.sha256)), 'Two tracks share a sha256')
    .refine(
      (tracks) => allDifferent(tracks.map((t) => t.filename.toLowerCase())),
      'Two filenames are equal without regard to case',
    ),
});
export type Manifest = z.infer<typeof ManifestSchema>;
