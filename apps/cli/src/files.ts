import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, realpath, rename, rm } from 'node:fs/promises';
import path from 'node:path';

export const isMissing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative.split(path.sep)[0] !== '..' && !path.isAbsolute(relative);
}

/** The real path of something that may not exist yet: links are followed in the part that does. */
export async function realTarget(target: string): Promise<string> {
  try {
    return await realpath(target);
  } catch (error) {
    const parent = path.dirname(target);
    if (!isMissing(error) || parent === target) throw error;
    return path.join(await realTarget(parent), path.basename(target));
  }
}

/** `write` fills a temporary file, which then takes the place of `file`. A failed write leaves nothing behind. */
export async function writeAtomic(
  file: string,
  write: (temporary: string) => Promise<unknown>,
): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await write(temporary);
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function sha256File(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/**
 * Like `Promise.all(items.map(work))`, with at most `limit` items in progress. After a failure no new item is
 * started, and the error comes when the items in progress have ended: nothing goes on behind the caller's back.
 */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  const queue = items.entries();
  let failure: { error: unknown } | undefined;
  async function worker(): Promise<void> {
    // The workers share one iterator, so each item is taken once.
    for (const [index, item] of queue) {
      try {
        results[index] = await work(item);
      } catch (error) {
        failure ??= { error };
      }
      if (failure) return;
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  if (failure) throw failure.error;
  return results;
}
