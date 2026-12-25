import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { blobKey, type Manifest, ManifestSchema, manifestKey } from '@lazylocal/contracts';
import { hasHash } from './cache.ts';
import { isMissing, messageOf, writeAtomic } from './files.ts';
import type { Remote } from './remote.ts';

/** Where a pack's finished MP3s and its manifest go: the local folder store, or a server. */
export interface Store {
  /** For messages: the manifest's file, or the server's address. */
  place(packId: string): string;
  readManifest(packId: string): Promise<Manifest | undefined>;
  hasBlob(sha256: string): Promise<boolean>;
  /** `file` is the finished MP3 with this hash. */
  putBlob(sha256: string, file: string): Promise<void>;
  writeManifest(manifest: Manifest): Promise<void>;
  /** A stored MP3 as a file, if the store can give one: a server only takes them. */
  blobFile?(sha256: string): string;
  /** How many blobs to store at once. */
  parallel: number;
}

export function localStore(folder: string): Store {
  const blobFile = (sha256: string) => path.join(folder, blobKey(sha256));
  const manifestFile = (packId: string) => path.join(folder, manifestKey(packId));
  return {
    place: manifestFile,
    async readManifest(packId) {
      const file = manifestFile(packId);
      try {
        return ManifestSchema.parse(JSON.parse(await readFile(file, 'utf8')));
      } catch (error) {
        if (isMissing(error)) return undefined;
        throw new Error(`Cannot read the pack's manifest ${file}: ${messageOf(error)}`);
      }
    },
    // The bytes are read, so a damaged blob is replaced.
    hasBlob: (sha256) => hasHash(blobFile(sha256), sha256),
    putBlob: (sha256, file) =>
      writeAtomic(blobFile(sha256), (temporary) => copyFile(file, temporary)),
    writeManifest: (manifest) =>
      writeAtomic(manifestFile(manifest.packId), (temporary) =>
        writeFile(temporary, `${JSON.stringify(manifest, null, 2)}\n`),
      ),
    blobFile,
    parallel: 1,
  };
}

export function remoteStore(remote: Remote): Store {
  return {
    place: () => remote.origin,
    readManifest: (packId) => remote.getManifest(packId),
    hasBlob: (sha256) => remote.hasBlob(sha256),
    putBlob: (sha256, file) => remote.putBlob(sha256, file),
    writeManifest: (manifest) => remote.putManifest(manifest),
    parallel: 3,
  };
}
