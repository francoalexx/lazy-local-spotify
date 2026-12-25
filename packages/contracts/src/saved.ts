import { Sha256Schema, TimestampSchema } from './formats.ts';
import { z } from './zod.ts';

/** Track hash to the time it was saved. */
export const SavedTracksSchema = z.record(Sha256Schema, TimestampSchema);
export type SavedTracks = z.infer<typeof SavedTracksSchema>;

/** `packs/<packId>/saved/<linkId>.json`: what one recipient has saved. */
export const SavedLedgerSchema = z.strictObject({
  schemaVersion: z.literal(1),
  saved: SavedTracksSchema,
});
export type SavedLedger = z.infer<typeof SavedLedgerSchema>;
