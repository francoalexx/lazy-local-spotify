import { LinkIdSchema, Sha256Schema, TimestampSchema } from './formats.ts';
import { LinkSchema } from './links.ts';
import { ManifestSchema } from './manifest.ts';
import { SavedTracksSchema } from './saved.ts';
import { ShareLinkSchema } from './share-link.ts';
import { z } from './zod.ts';

// Every JSON body in docs/plan.md, API. A route that is not named here has no JSON body.

/** `GET /api/v1/packs/:packId/manifest`, and the same path under `/api/v1/admin`. */
export const GetManifestResponseSchema = ManifestSchema;
export type GetManifestResponse = z.infer<typeof GetManifestResponseSchema>;

/** `GET /api/v1/packs/:packId/saved` */
export const GetSavedResponseSchema = z.strictObject({ saved: SavedTracksSchema });
export type GetSavedResponse = z.infer<typeof GetSavedResponseSchema>;

/** `POST /api/v1/packs/:packId/saved` */
export const PostSavedRequestSchema = z.strictObject({ sha256: z.array(Sha256Schema).min(1) });
export type PostSavedRequest = z.infer<typeof PostSavedRequestSchema>;

/** `PUT /api/v1/admin/packs/:packId/manifest`. The schema cannot see the path: compare its packId yourself. */
export const PutManifestRequestSchema = ManifestSchema;
export type PutManifestRequest = z.infer<typeof PutManifestRequestSchema>;

/** `GET /api/v1/admin/packs/:packId/links` */
export const ListLinksResponseSchema = z.strictObject({
  links: z.array(LinkSchema.omit({ tokenSha256: true })),
});
export type ListLinksResponse = z.infer<typeof ListLinksResponseSchema>;

/** `POST /api/v1/admin/packs/:packId/links` */
export const CreateLinkRequestSchema = z.strictObject({
  label: z.string().min(1),
  expiresAt: TimestampSchema.nullable(),
});
export type CreateLinkRequest = z.infer<typeof CreateLinkRequestSchema>;

/** The answer to the POST above. `url` is the share link: the only time the token is shown. */
export const CreateLinkResponseSchema = z.strictObject({ id: LinkIdSchema, url: ShareLinkSchema });
export type CreateLinkResponse = z.infer<typeof CreateLinkResponseSchema>;

export const ErrorCodeSchema = z.enum([
  'invalid_token',
  'link_revoked',
  'link_expired',
  'not_in_pack',
  'bad_request',
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

/** The body of every error but the plan's two bare 404s for the sender. Decide on `code`; `message` is for people. */
export const ErrorResponseSchema = z.strictObject({
  error: z.strictObject({ code: ErrorCodeSchema, message: z.string().min(1) }),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
