import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import type { Storage } from './storage.ts';

function missing(error: NodeJS.ErrnoException): null {
  if (error.code === 'ENOENT') return null;
  throw error;
}

// One task per file at a time. Nothing can change between a version check and its rename, and no reader has the file
// open during the rename, which Windows refuses. This covers one process, which is all that ever serves a folder.
// A lock file would stay behind after a crash and block the key.
const tasks = new Map<string, Promise<unknown>>();

function oneAtATime<T>(path: string, work: () => Promise<T>): Promise<T> {
  const task = (tasks.get(path) ?? Promise.resolve()).then(work, work);
  tasks.set(path, task);
  const forget = () => {
    if (tasks.get(path) === task) tasks.delete(path);
  };
  task.then(forget, forget);
  return task;
}

export function localStorage(folder: string): Storage {
  // Absolute, so that one file has one queue however the folder was written.
  const root = resolve(folder);
  return {
    async readJson(key) {
      const path = join(root, key);
      const version = await oneAtATime(path, () => readFile(path, 'utf8').catch(missing));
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
        return await oneAtATime(path, async () => {
          // The name is the hash, so a blob that is there is this one, and someone may be downloading it.
          if (!(await stat(path).catch(missing))) await rename(temp, path);
          return true;
        });
      } finally {
        await rm(temp, { force: true });
      }
    },
  };
}
