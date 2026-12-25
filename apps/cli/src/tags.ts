import path from 'node:path';

export interface Tags {
  title: string;
  artist: string;
  album: string | null;
  trackNumber: number | null;
}

const clean = (text = ''): string =>
  text
    .replace(/\s+/g, ' ')
    .replace(/\p{Cc}/gu, '')
    .normalize('NFC')
    .trim();

/** The plan's order, field by field: the source's tag, then `Artist - Title.ext`, then the fallback. */
export function chooseTags(sourceTags: Record<string, string>, file: string): Tags {
  // FLAC keeps the case its tags were written in.
  const byName = new Map(
    Object.entries(sourceTags).map(([key, value]) => [key.toLowerCase(), value]),
  );
  const tag = (name: string): string => clean(byName.get(name));

  const name = clean(path.parse(file).name);
  const [, nameArtist, nameTitle] = /^(.+?) - (.+)$/.exec(name) ?? [];
  // "3" or "3/12"
  const trackNumber = Number(/^\d{1,9}(?!\d)/.exec(tag('track'))?.[0] ?? 0);
  return {
    title: tag('title') || nameTitle || name || 'Untitled',
    artist: tag('artist') || nameArtist || 'Unknown Artist',
    album: tag('album') || null,
    trackNumber: trackNumber || null,
  };
}
