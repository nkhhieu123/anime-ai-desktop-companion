import { randomUUID } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';

/** Export to the destination the user selected; publish only the complete JSON file. */
export async function exportMemoryFile(path: string, json: string): Promise<void> {
  if (extname(path).toLowerCase() !== '.json') throw new Error('Expected a JSON destination');
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, json, { flag: 'wx', mode: 0o600 });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}
