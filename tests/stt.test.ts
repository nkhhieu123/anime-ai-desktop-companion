import { spawn } from 'node:child_process';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeWav, isPcmWav, MAX_WAV_BYTES, type SttSettings } from '@shared/stt';
import { allowsMicrophone, Dictation } from '../src/main/voice/dictation';
import { isSttPath, WhisperEngine } from '../src/main/voice/whisper';

const wav = encodeWav(new Float32Array([-1, 0, 0.5, 1]));

describe('PCM transport', () => {
  it('encodes a mono 16-bit little endian WAV', () => {
    expect(isPcmWav(wav)).toBe(true);
    const data = new DataView(wav.buffer);
    expect(data.getUint32(24, true)).toBe(16000);
    expect([44, 46, 48, 50].map((pos) => data.getInt16(pos, true))).toEqual([-32768, 0, 16384, 32767]);
    expect(isPcmWav(wav.subarray(0, wav.length - 2))).toBe(false);
    expect(isPcmWav(new Uint8Array(MAX_WAV_BYTES + 2))).toBe(false);
  });
});

describe('microphone permission', () => {
  it('grants audio only to the trusted chat main frame during a recording gesture', () => {
    expect(allowsMicrophone(true, true, true, 'media', ['audio'])).toBe(true);
    for (const [recording, chat, frame, permission, types] of [
      [false, true, true, 'media', ['audio']], [true, false, true, 'media', ['audio']],
      [true, true, false, 'media', ['audio']], [true, true, true, 'media', ['video', 'audio']],
      [true, true, true, 'media', []], [true, true, true, 'notifications', ['audio']],
    ] as const) {
      expect(allowsMicrophone(recording, chat, frame, permission, types)).toBe(false);
    }
  });
});

describe('whisper.cpp adapter', () => {
  let dir: string;
  let settings: SttSettings;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'companion-stt-'));
    settings = {
      executable: join(dir, process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli'),
      model: join(dir, 'model with spaces & punctuation.bin'), language: 'vi',
    };
    await Promise.all([writeFile(settings.executable, ''), writeFile(settings.model, '')]);
  });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  function fakeCli(script: string, timeout = 5000) {
    const start = vi.fn((_file: string, args: string[]) =>
      spawn(process.execPath, ['-e', script, '--', ...args], { windowsHide: true, stdio: 'pipe', cwd: dir }));
    return { engine: new WhisperEngine(start, timeout), start };
  }

  it('pipes WAV on stdin, passes fixed arguments, and reads only the transcript', async () => {
    const { start, engine } = fakeCli(`
      const chunks = [];
      process.stdin.on('data', c => chunks.push(c)).on('end', () => {
        if (Buffer.concat(chunks).toString('hex') !== '${Buffer.from(wav).toString('hex')}') process.exit(3);
        process.stderr.write('ignore diagnostic');
        process.stdout.write('  Xin chào  ');
      });`);
    const before = await readdir(dir);
    expect(await engine.transcribe(settings, wav, new AbortController().signal)).toEqual({ ok: true, text: 'Xin chào' });
    expect(start).toHaveBeenCalledWith(settings.executable, ['-m', settings.model, '-l', 'vi', '-nt', '-np', '-otxt', '-of', '-', '-f', '-']);
    expect(await readdir(dir)).toEqual(before);
  });

  it('kills timed-out and cancelled processes without leaving audio behind', async () => {
    const before = await readdir(dir);
    const timeout = fakeCli('setInterval(() => {}, 1000)', 60);
    expect(await timeout.engine.transcribe(settings, wav, new AbortController().signal)).toEqual({ ok: false, error: 'timeout' });
    const abort = new AbortController();
    const stalled = fakeCli('setInterval(() => {}, 1000)');
    const pending = stalled.engine.transcribe(settings, wav, abort.signal);
    await vi.waitFor(() => expect(stalled.start).toHaveBeenCalledOnce());
    abort.abort();
    expect(await pending).toEqual({ ok: false, error: 'cancelled' });
    expect(await readdir(dir)).toEqual(before);
  });

  it('reports missing setup, empty speech and a broken binary', async () => {
    const { engine, start } = fakeCli('process.stdin.resume()');
    expect(isSttPath(process.execPath, 'executable')).toBe(false);
    expect(await engine.transcribe({ ...settings, model: '' }, wav, new AbortController().signal)).toEqual({ ok: false, error: 'setup' });
    expect(start).not.toHaveBeenCalled();
    expect(await engine.transcribe(settings, wav, new AbortController().signal)).toEqual({ ok: false, error: 'empty' });
    expect(await fakeCli('process.exit(3)').engine.transcribe(settings, wav, new AbortController().signal)).toEqual({ ok: false, error: 'failed' });
  });

  it('requires an explicit begin per recording; cancellation closes the permission window', async () => {
    const { engine } = fakeCli('process.stdin.resume()');
    const save = vi.fn();
    const session = new Dictation({ engine, read: () => settings, save, pick: async () => undefined });
    expect(await session.transcribe(wav)).toEqual({ ok: false, error: 'permission' });
    expect(session.canRequestMicrophone()).toBe(false);
    expect(session.begin()).toEqual({ ok: true });
    expect(session.canRequestMicrophone()).toBe(true);
    session.cancel();
    expect(session.canRequestMicrophone()).toBe(false);
    expect(session.setLanguage('en')).toEqual({ ...settings, language: 'en' });
    expect(session.setLanguage('invalid')).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
  });
});
