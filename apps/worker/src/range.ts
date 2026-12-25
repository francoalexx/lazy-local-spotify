import type { ByteRange } from './storage.ts';

// Ignore unknown range units. Reject invalid or multiple byte ranges with 416.
export function byteRange(header: string | null, size: number): ByteRange | undefined | null {
  if (header === null || !/^bytes\b/i.test(header)) return undefined;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header);
  if (!match) return null;
  const [, first, last] = match;
  if (!first) {
    const length = Math.min(Number(last), size);
    return length > 0 ? { offset: size - length, length } : null;
  }
  const offset = Number(first);
  const end = last ? Math.min(Number(last), size - 1) : size - 1;
  return offset <= end ? { offset, length: end - offset + 1 } : null;
}
