import { LinkIdSchema, Sha256Schema, TimestampSchema } from './formats.ts';
import { z } from './zod.ts';

/** One entry of `links.json`. The token itself is never stored. */
export const LinkSchema = z.strictObject({
  id: LinkIdSchema,
  /** SHA-256 of the token's 43 characters as sent in the Authorization header, not of the bytes they encode. */
  tokenSha256: Sha256Schema,
  label: z.string().min(1),
  createdAt: TimestampSchema,
  /** `null`: never expires. */
  expiresAt: TimestampSchema.nullable(),
  /** `null`: not revoked. */
  revokedAt: TimestampSchema.nullable(),
});
export type Link = z.infer<typeof LinkSchema>;

/** `packs/<packId>/links.json` */
export const LinksFileSchema = z.strictObject({
  schemaVersion: z.literal(1),
  links: z
    .array(LinkSchema)
    .refine(
      (links) => new Set(links.map((link) => link.id)).size === links.length,
      'Two links share an id',
    ),
});
export type LinksFile = z.infer<typeof LinksFileSchema>;
