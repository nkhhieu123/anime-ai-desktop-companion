import { opendir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';

/** Only list names below the folder selected in the native picker for this request. */
export async function searchFiles(directory: string, query: string, signal: AbortSignal): Promise<string[]> {
  const root = await realpath(directory);
  const result: string[] = [];
  const pending = [root];
  let visited = 0;
  const term = query.toLowerCase();
  while (pending.length && visited < 10_000 && result.length < 50) {
    signal.throwIfAborted();
    const path = pending.pop()!;
    const rel = relative(root, await realpath(path));
    if (isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep)) continue;
    const dir = await opendir(path).catch(() => null);
    if (!dir) continue;
    for await (const item of dir) {
      signal.throwIfAborted();
      if (++visited > 10_000 || result.length >= 50) break;
      if (item.isSymbolicLink()) continue;
      const child = join(path, item.name);
      if (item.isDirectory()) pending.push(child);
      if (item.isFile() && item.name.toLowerCase().includes(term)) result.push(relative(root, child));
    }
  }
  return result;
}
