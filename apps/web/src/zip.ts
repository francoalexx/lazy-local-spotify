// A ZIP file without compression: MP3s do not get smaller. Only what the format needs for that, and no ZIP64, so it
// must stay under 4 GB and 65,536 files. Format: PKWARE's APPNOTE.TXT, 4.3.

const VERSION = 20;
/** Names are UTF-8. */
const FLAGS = 0x0800;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ (CRC_TABLE[(crc ^ byte) & 0xff] as number);
  return (crc ^ 0xffffffff) >>> 0;
}

/** The numbers one after the other, each with its size in bytes, lowest byte first. */
function record(...fields: [size: 2 | 4, value: number][]): Uint8Array<ArrayBuffer> {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)));
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return new Uint8Array(view.buffer);
}

/** The files, side by side, with no folder around them: Windows and macOS make one with the ZIP file's name. */
export async function zipOf(files: File[]): Promise<Blob> {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

  const contents: BlobPart[] = [];
  const directory: BlobPart[] = [];
  let contentsSize = 0;
  let directorySize = 0;
  for (const file of files) {
    const name = new TextEncoder().encode(file.name);
    const crc = crc32(new Uint8Array(await file.arrayBuffer()));
    // The same in both places: from "version needed" up to the length of the extra field, of which there is none.
    const about: Parameters<typeof record> = [
      [2, VERSION],
      [2, FLAGS],
      [2, 0], // stored, not compressed
      [2, time],
      [2, date],
      [4, crc],
      [4, file.size],
      [4, file.size],
      [2, name.length],
      [2, 0],
    ];
    const local = record([4, 0x04034b50], ...about);
    // Then: comment length, disk, two kinds of attributes, and where the file starts.
    const entry = record(
      [4, 0x02014b50],
      [2, VERSION],
      ...about,
      [2, 0],
      [2, 0],
      [2, 0],
      [4, 0],
      [4, contentsSize],
    );
    contents.push(local, name, file);
    directory.push(entry, name);
    contentsSize += local.length + name.length + file.size;
    directorySize += entry.length + name.length;
  }
  const end = record(
    [4, 0x06054b50],
    [2, 0],
    [2, 0],
    [2, files.length],
    [2, files.length],
    [4, directorySize],
    [4, contentsSize],
    [2, 0],
  );
  return new Blob([...contents, ...directory, end], { type: 'application/zip' });
}
