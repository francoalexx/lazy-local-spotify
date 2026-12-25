import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import type { Storage } from './storage.ts';

function missing(error: NodeJS.ErrnoException): null {
  if (error.code === 'ENOENT') return null;
  throw error;
}

export function localStorage(root: string): Storage {
  return {
    async readJson(key) {
      const version = await readFile(join(root, key), 'utf8').catch(missing);
      return version === null ? null : { value: JSON.parse(version), version };
    },

    async writeJson(key, value, version) {
      const path = join(root, key);
      await mkdir(dirname(path), { recursive: true });
      // For conditional writes the temp file doubles as an exclusive lock through rename.
      const temp = version === undefined ? `${path}.${randomUUID()}.tmp` : `${path}.tmp`;
      const file = await open(temp, 'wx').catch((error) => {
        if (version !== undefined && error.code === 'EEXIST') return null;
        throw error;
      });
      if (!file) return false;
      let published = false;
      try {
        try {
          if (version !== undefined && (await readFile(path, 'utf8').catch(missing)) !== version) {
            return false;
          }
          await file.writeFile(JSON.stringify(value));
        } finally {
          await file.close();
        }
        await rename(temp, path);
        published = true;
        return true;
      } finally {
        // After rename, another writer may already own the same temp name.
        if (!published) await rm(temp, { force: true });
      }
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
