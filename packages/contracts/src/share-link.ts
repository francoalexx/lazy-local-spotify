import { isLinkToken, isPackId } from './formats.ts';
import { z } from './zod.ts';

export interface ShareLink {
  /** Scheme and host, with no trailing slash: `https://<host>`. */
  origin: string;
  packId: string;
  token: string;
}

// Plain http is only for `lazylocal serve` on the same machine; browsers treat these hosts as secure.
const ORIGIN = /^(?:https:\/\/[^\s/?#@\\]+|http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?)$/;
const SHARE_LINK = /^([^/]+\/\/[^/]+)\/p\/([^/?#]+)#t=(.+)$/;

// ORIGIN limits what may be there; z.url() then has the platform's URL parser refuse impossible hosts and ports.
const isOrigin = (value: string): boolean => ORIGIN.test(value) && z.url().safeParse(value).success;

const isShareLink = ({ origin, packId, token }: ShareLink): boolean =>
  isOrigin(origin) && isPackId(packId) && isLinkToken(token);

/** `<origin>/p/<packId>#t=<token>`. Throws if a part is malformed. The error never contains the token. */
export function buildShareLink(link: ShareLink): string {
  if (!isShareLink(link)) throw new TypeError('Malformed origin, pack id or token');
  return `${link.origin}/p/${link.packId}#t=${link.token}`;
}

/** The parts of a share link, or `null` if the text is not exactly one. */
export function parseShareLink(url: string): ShareLink | null {
  const [, origin, packId, token] = SHARE_LINK.exec(url) ?? [];
  if (!origin || !packId || !token) return null;
  const link = { origin, packId, token };
  return isShareLink(link) ? link : null;
}

export const ShareLinkSchema = z
  .string()
  .refine((url) => parseShareLink(url) !== null, 'Expected https://<host>/p/<packId>#t=<token>');
