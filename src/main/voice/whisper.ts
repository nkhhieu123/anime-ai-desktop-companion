import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { basename, isAbsolute } from 'node:path';
import { isPcmWav, isSttLanguage, type SttFile, type SttResult, type SttSettings } from '@shared/stt';

export interface SttEngine {
  transcribe(settings: SttSettings, wav: Uint8Array, signal: AbortSignal): Promise<SttResult>;
}

/** Only paths selected with the native picker enter these settings. */
export function isSttPath(value: unknown, kind: SttFile): value is string {
  if (typeof value !== 'string' || value.includes('\0') || !isAbsolute(value) || /^[\\/]{2}/u.test(value)) return false;
  if (kind === 'model') return /\.bin$/iu.test(basename(value));
  return basename(value).toLowerCase() === (process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli');
}

export function readSttSettings(value: unknown): SttSettings {
  const saved = (value && typeof value === 'object' ? value : {}) as Partial<SttSettings>;
  return {
    executable: isSttPath(saved.executable, 'executable') ? saved.executable : '',
    model: isSttPath(saved.model, 'model') ? saved.model : '',
    language: isSttLanguage(saved.language) ? saved.language : 'auto',
  };
}

const launch = (executable: string, args: string[]) =>
  spawn(executable, args, { windowsHide: true, shell: false, stdio: 'pipe' });

export class WhisperEngine implements SttEngine {
  constructor(
    private readonly start: (executable: string, args: string[]) => ChildProcessWithoutNullStreams = launch,
    private readonly timeoutMs = 120_000,
  ) {}

  async transcribe(settings: SttSettings, wav: Uint8Array, signal: AbortSignal): Promise<SttResult> {
    if (!isPcmWav(wav)) return { ok: false, error: 'audio' };
    const { executable, model, language } = readSttSettings(settings);
    if (!executable || !model) return { ok: false, error: 'setup' };
    try {
      const [cli, weights] = await Promise.all([stat(executable), stat(model)]);
      if (!cli.isFile() || !weights.isFile()) return { ok: false, error: 'setup' };
    } catch {
      return { ok: false, error: 'setup' };
    }
    if (signal.aborted) return { ok: false, error: 'cancelled' };
    return new Promise<SttResult>((resolve) => {
      const child = this.start(executable, ['-m', model, '-l', language, '-nt', '-np', '-otxt', '-of', '-', '-f', '-']);
      const chunks: Buffer[] = [];
      let length = 0;
      let failure: 'failed' | 'timeout' | 'cancelled' | undefined;
      const stop = (reason: typeof failure) => {
        failure ??= reason;
        child.kill('SIGKILL');
      };
      const cancel = () => stop('cancelled');
      const timer = setTimeout(() => stop('timeout'), this.timeoutMs);
      signal.addEventListener('abort', cancel, { once: true });
      // Never write audio to disk. The CLI reads a binary WAV from stdin;
      // transcript and diagnostics stay in separate bounded/ignored streams.
      child.stderr.resume();
      child.stdout.on('data', (chunk: Buffer) => {
        length += chunk.length;
        if (length > 128 * 1024) stop('failed');
        else chunks.push(chunk);
      });
      child.stdin.on('error', () => stop('failed'));
      child.on('error', () => { failure ??= 'failed'; });
      child.on('close', (code) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        if (failure || code !== 0) return resolve({ ok: false, error: failure ?? 'failed' });
        const text = Buffer.concat(chunks).toString('utf8').trim().normalize('NFC');
        resolve(text ? { ok: true, text } : { ok: false, error: 'empty' });
      });
      child.stdin.end(wav);
    });
  }
}
