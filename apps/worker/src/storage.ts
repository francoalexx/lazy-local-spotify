export interface ByteRange {
  offset: number;
  length: number;
}

export interface Storage {
  readJson(key: string): Promise<{ value: unknown; version: string } | null>;
  // No version overwrites, null creates, a string replaces only that version. False means nothing was written: wait,
  // read again if there is a version, and retry.
  writeJson(key: string, value: unknown, version?: string | null): Promise<boolean>;
  size(key: string): Promise<number | null>;
  readBlob(key: string, range?: ByteRange): Promise<ReadableStream<Uint8Array>>;
  // `body` has a known length: R2 needs one. False means the bytes did not match and nothing was written.
  writeBlob(key: string, body: ReadableStream<Uint8Array>, sha256: string): Promise<boolean>;
}
