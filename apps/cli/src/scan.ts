import { readdir } from 'node:fs/promises';
import path from 'node:path';

const AUDIO = new Set(['.mp3', '.m4a', '.wav', '.flac', '.mp4']);

/** Every audio file under `folder`, as paths relative to it with `/`, in the same order on every system. */
export async function scan(folder: string): Promise<string[]> {
  const found: string[] = [];
  async function visit(relative: string): Promise<void> {
    for (const entry of await readdir(path.join(folder, relative), { withFileTypes: true })) {
      // Hidden means a name that starts with a dot. Node cannot see the Windows attribute.
      if (entry.name.startsWith('.')) continue;
      const file = path.posix.join(relative, entry.name);
      // A symbolic link is neither a directory nor a file here, so it is skipped.
      if (entry.isDirectory()) await visit(file);
      else if (entry.isFile() && AUDIO.has(path.extname(entry.name).toLowerCase())) {
        found.push(file);
      }
    }
  }
  await visit('');
  // By code unit, not by locale. macOS may list a name decomposed (NFD), so names are compared as NFC.
  const key = (file: string): string => file.normalize('NFC');
  return found.sort((a, b) => (key(a) < key(b) ? -1 : 1));
}
