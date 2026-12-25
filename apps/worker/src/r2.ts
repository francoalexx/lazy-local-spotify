import type { Storage } from './storage.ts';

export function r2Storage(bucket: R2Bucket): Storage {
  return {
    async readJson(key) {
      const object = await bucket.get(key);
      return object && { value: await object.json(), version: object.etag };
    },

    async writeJson(key, value, version) {
      const body = JSON.stringify(value);
      if (version === undefined) {
        await bucket.put(key, body);
        return true;
      }
      const onlyIf =
        version === null ? new Headers({ 'If-None-Match': '*' }) : { etagMatches: version };
      return (await bucket.put(key, body, { onlyIf })) !== null;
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
        if (error instanceof Error && error.message.endsWith('(10037)')) return false;
        throw error;
      }
    },
  };
}
