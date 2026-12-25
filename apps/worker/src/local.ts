import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import type { Storage } from './storage.ts';

function missing(error: NodeJS.ErrnoException): null {
  if (error.code === 'ENOENT') return null;
  throw error;
}

// One writer per file at a time, so nothing can change between the version check and the rename. This covers one
// process, which is all that ever serves a folder. A lock file would stay behind after a crash and block the key.
const writes = new Map<string, Promise<unknown>>();

function oneAtATime<T>(path: string, work: () => Promise<T>): Promise<T> {
  const result = (writes.get(path) ?? Promise.resolve()).then(work, work);
  writes.set(path, result);
  return result;
}

export function localStorage(root: string): Storage {
  return {
    async readJson(key) {
      const version = await readFile(join(root, key), 'utf8').catch(missing);
      return version === null ? null : { value: JSON.parse(version), version };
    },

    writeJson(key, value, version) {
      const path = join(root, key);
      return oneAtATime(path, async () => {
        if (version !== undefined && (await readFile(path, 'utf8').catch(missing)) !== version) {
          return false;
        }
        await mkdir(dirname(path), { recursive: true });
        const temp = `${path}.${randomUUID()}.tmp`;
        try {
          await writeFile(temp, JSON.stringify(value), { flag: 'wx' });
          await rename(temp, path);
        } finally {
          await rm(temp, { force: true });
        }
        return true;
      });
    },

    async size(key) {
      return (await stat(join(root, key)).catch(missing))?.size ?? null;
    },

    async readBlob(key, range) {
      const options = range && { start: range.offset, end: range.offset + range.length - 1 };
      return Readable.toWeb(createReadStream(join(root, key), options), {
        strategy: { highWaterMark: 1 },
      });
    },

    async writeBlob(key, body, sha256) {
      const path = join(root, key);
      await mkdir(dirname(path), { recursive: true });
      const temp = `${path}.${randomUUID()}.tmp`;
      const hash = createHash('sha256');
      async function* chunks() {
        for await (const chunk of body) {
          hash.update(chunk);
          yield chunk;
        }
      }
      try {
        await writeFile(temp, chunks(), { flag: 'wx' });
        if (hash.digest('hex') !== sha256) return false;
        await rename(temp, path);
        return true;
      } finally {
        await rm(temp, { force: true });
      }
    },
  };
}
