import { z } from './zod.ts';

const FORBIDDEN = /[/\\:*?"<>|\p{Cc}]/u;
const MAX_BYTES = 255;

function utf8Length(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/**
 * A track's file name: one path segment, with nothing iOS or a share sheet would have to change. This is the check,
 * not the recipe: the CLI builds names by the stricter rules in docs/plan.md, Audio pipeline.
 */
export const FilenameSchema = z
  .string()
  .regex(/[^. ]\.mp3$/, 'Expected a name ending in .mp3, with no dot or space before it')
  .refine((name) => !FORBIDDEN.test(name), 'Contains a character that is not allowed in a filename')
  .refine((name) => name.isWellFormed(), 'Contains half of a surrogate pair')
  .refine((name) => name === name.normalize('NFC'), 'Expected Unicode NFC')
  .refine((name) => utf8Length(name) <= MAX_BYTES, `Longer than ${MAX_BYTES} bytes`);

/**
 * Two filenames collide when their keys are equal. Use this to decide who gets ` (2)`: the manifest is checked with
 * it. Upper case, because lower case keeps the two forms of the Greek sigma apart.
 */
export const filenameCollisionKey = (name: string): string => name.toUpperCase();
