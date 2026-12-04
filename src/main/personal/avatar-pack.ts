import { lstat, open, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { AvatarPack } from '@shared/personal';

const MAX_IMAGE = 2 * 1024 * 1024;
const MAX_SIDE = 1024;
const png = Buffer.from('89504e470d0a1a0a', 'hex');
const prefix = 'data:image/png;base64,';

async function readBounded(path: string, limit: number): Promise<Buffer> {
  const handle = await open(path, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > limit || stat.size === 0) throw new Error('Invalid pack file size');
    const data = Buffer.alloc(stat.size);
    let read = 0;
    while (read < data.length) {
      const { bytesRead } = await handle.read(data, read, data.length - read, read);
      if (!bytesRead) throw new Error('Incomplete pack file');
      read += bytesRead;
    }
    return data;
  } finally {
    await handle.close();
  }
}

function pngWithinBounds(bytes: Buffer): boolean {
  if (bytes.length < 33 || bytes.length > MAX_IMAGE || !bytes.subarray(0, 8).equals(png)
    || bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') return false;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  return width >= 1 && height >= 1 && width <= MAX_SIDE && height <= MAX_SIDE;
}

function validName(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && value.length <= 80 && !/[\r\n]/.test(value);
}

export async function importAvatarPack(manifest: string, decodePng: (data: Buffer) => Buffer): Promise<AvatarPack> {
  const file = await realpath(manifest);
  const dir = dirname(file);
  const meta: unknown = JSON.parse((await readBounded(file, 4096)).toString('utf8').replace(/^\uFEFF/, ''));
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw new Error('Invalid avatar manifest');
  const fields = meta as Record<string, unknown>;
  if (fields.version !== 1 || !validName(fields.name)
    || Object.keys(fields).some((k) => !['version', 'name', 'idle', 'speaking'].includes(k))) {
    throw new Error('Unsupported avatar manifest');
  }

  const loadImage = async (name: unknown) => {
    if (typeof name !== 'string' || !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,89}\.png$/i.test(name)
      || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name)) throw new Error('Invalid PNG filename');
    const path = join(dir, name);
    if (!(await lstat(path)).isFile() || dirname(await realpath(path)) !== dir) throw new Error('Expected an image in the pack');
    const input = await readBounded(path, MAX_IMAGE);
    if (!pngWithinBounds(input)) throw new Error('Invalid PNG dimensions');
    // Send a freshly encoded PNG from Electron's image decoder to the renderer.
    const output = decodePng(input);
    if (!pngWithinBounds(output)) throw new Error('Invalid PNG image');
    return prefix + output.toString('base64');
  };
  const idle = await loadImage(fields.idle);
  const speaking = fields.speaking === undefined ? undefined : await loadImage(fields.speaking);
  return { name: fields.name.trim(), idle, ...(speaking ? { speaking } : {}) };
}

export function restoreAvatarPack(raw: unknown): AvatarPack | null {
  if (!raw || typeof raw !== 'object') return null;
  const { name, idle, speaking } = raw as Record<string, unknown>;
  const image = (value: unknown): value is string => typeof value === 'string'
    && value.startsWith(prefix) && value.length <= prefix.length + Math.ceil(MAX_IMAGE / 3) * 4
    && pngWithinBounds(Buffer.from(value.slice(prefix.length), 'base64'));
  if (!validName(name) || !image(idle) || (speaking !== undefined && !image(speaking))) return null;
  return { name, idle, ...(speaking ? { speaking } : {}) };
}
