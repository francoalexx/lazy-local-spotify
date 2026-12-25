import { isLinkId, isPackId, isSha256 } from './formats.ts';

// Where each object lives: R2 keys, and relative paths in the local folder store. Every part is checked, so a value
// taken from a URL cannot point outside its folder.

function checked(value: string, isValid: (value: string) => boolean, what: string): string {
  if (!isValid(value)) throw new TypeError(`Malformed ${what}`);
  return value;
}

export const blobKey = (sha256: string): string =>
  `blobs/${checked(sha256, isSha256, 'sha256')}.mp3`;

const packPrefix = (packId: string): string => `packs/${checked(packId, isPackId, 'pack id')}`;

export const manifestKey = (packId: string): string => `${packPrefix(packId)}/manifest.json`;

export const linksKey = (packId: string): string => `${packPrefix(packId)}/links.json`;

export const savedKey = (packId: string, linkId: string): string =>
  `${packPrefix(packId)}/saved/${checked(linkId, isLinkId, 'link id')}.json`;
