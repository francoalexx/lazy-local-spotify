import { z } from './zod.ts';

const PACK_ID = /^pk_[0-9a-z]{8}$/;
const LINK_ID = /^lk_[1-9][0-9]*$/;
const SHA256 = /^[0-9a-f]{64}$/;
// 32 bytes as base64url without padding: 43 characters, the last of which carries only four bits.
const LINK_TOKEN = /^[0-9A-Za-z_-]{42}[AEIMQUYcgkosw048]$/;

export const isPackId = (value: string): boolean => PACK_ID.test(value);
export const isLinkId = (value: string): boolean => LINK_ID.test(value);
/** Lowercase hex only, so that one hash has one spelling and one R2 key. */
export const isSha256 = (value: string): boolean => SHA256.test(value);
export const isLinkToken = (value: string): boolean => LINK_TOKEN.test(value);

export const PackIdSchema = z.string().regex(PACK_ID, 'Expected pk_ and 8 characters of 0-9a-z');
export const LinkIdSchema = z.string().regex(LINK_ID, 'Expected lk_ and a number from 1');
export const Sha256Schema = z.string().regex(SHA256, 'Expected 64 lowercase hex characters');
export const LinkTokenSchema = z.string().regex(LINK_TOKEN, 'Expected 32 bytes as base64url');

/** UTC with a `Z`, with or without fractions of a second. `Date.prototype.toISOString()` is valid. */
export const TimestampSchema = z.iso.datetime();
