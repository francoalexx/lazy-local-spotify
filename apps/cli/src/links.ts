import { isLinkId, type ListLinksResponse } from '@lazylocal/contracts';
import { loadConfig, resolvePack } from './config.ts';
import { type Remote, remoteOf } from './remote.ts';

type Link = ListLinksResponse['links'][number];

const DAY_MS = 24 * 60 * 60 * 1000;

/** The server and the pack that a link command is about. `target` is the pack's folder or its id. */
async function open(
  configFile: string,
  target: string,
): Promise<{ remote: Remote; packId: string }> {
  const config = await loadConfig(configFile);
  const remote = remoteOf(config, configFile);
  if (!remote) {
    throw new Error(`Links live on a server, and ${configFile} names none. Set "server" there`);
  }
  const pack = await resolvePack(config, target);
  if (!pack) throw new Error(`${configFile} has no pack for ${target}. Send the folder first`);
  return { remote, packId: pack.id };
}

/** A new share link. Its address is shown this once: the server keeps only a hash of its token. */
export async function createLink(
  configFile: string,
  target: string,
  label: string,
  days: number | undefined,
  now = Date.now(),
): Promise<{ id: string; url: string }> {
  const { remote, packId } = await open(configFile, target);
  const expiresAt = days === undefined ? null : new Date(now + days * DAY_MS).toISOString();
  return remote.createLink(packId, { label, expiresAt });
}

export async function listLinks(configFile: string, target: string): Promise<Link[]> {
  const { remote, packId } = await open(configFile, target);
  return remote.listLinks(packId);
}

export async function revokeLink(
  configFile: string,
  target: string,
  linkId: string,
): Promise<void> {
  const { remote, packId } = await open(configFile, target);
  // Checked before anything is sent or said: what was given may be a share link, with its secret in it.
  if (!isLinkId(linkId)) {
    throw new Error('A link id looks like lk_1. `lazylocal links` lists the ids of a pack');
  }
  if (!(await remote.revokeLink(packId, linkId))) {
    // Says so if it is the pack that the server does not have.
    await remote.listLinks(packId);
    throw new Error(`The pack has no link ${linkId}. \`lazylocal links\` lists them`);
  }
}

const day = (time: string): string => time.slice(0, 10);

/** One line per link: id, state and label. Dates are UTC. */
export function describeLink(link: Link, now = Date.now()): string {
  const { id, label, createdAt, expiresAt, revokedAt } = link;
  const state = revokedAt
    ? `revoked ${day(revokedAt)}`
    : !expiresAt
      ? 'active'
      : Date.parse(expiresAt) <= now
        ? `expired ${day(expiresAt)}`
        : `active until ${day(expiresAt)}`;
  return `${id}  ${state}, made ${day(createdAt)}  ${label}`;
}
