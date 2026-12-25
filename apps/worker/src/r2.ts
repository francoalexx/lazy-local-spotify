import type { Storage } from './storage.ts';

// The binding puts R2's error code at the end of the message.
const hasCode = (error: unknown, code: number) =>
  error instanceof Error && error.message.endsWith(`(${code})`);

export function r2Storage(bucket: R2Bucket): Storage {
  return {
    async readJson(key) {
      const object = await bucket.get(key);
      return object && { value: await object.json(), version: object.etag };
    },

    async writeJson(key, value, version) {
      const options: R2PutOptions = {};
      if (version === null) options.onlyIf = new Headers({ 'If-None-Match': '*' });
      else if (version !== undefined) options.onlyIf = { etagMatches: version };
      try {
        return (await bucket.put(key, JSON.stringify(value), options)) !== null;
      } catch (error) {
        // R2 takes about one write per second to one key and refuses the rest.
        if (hasCode(error, 10058)) return false;
        throw error;
      }
    },

    async size(key) {
      return (await bucket.head(key))?.size ?? null;
    },

    async readBlob(key, range) {
      const object = await bucket.get(key, range && { range });
      if (!object) throw new Error('Missing blob');
      return object.body;
    },

    async writeBlob(key, body, sha256) {
      try {
        await bucket.put(key, body, { sha256 });
        return true;
      } catch (error) {
        // R2 BadDigest. Other failures are server errors.
        if (hasCode(error, 10037)) return false;
        throw error;
      }
    },
  };
}
