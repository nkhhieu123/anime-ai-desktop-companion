import { join } from 'node:path';
import type { BrowserWindow } from 'electron';
import { isPcmWav } from '@shared/stt';
import type { SttEngine } from '../voice/whisper';

const TRANSCRIPT = 'Xin chào từ micro thử nghiệm';

export function createSmokeStt(dataDir: string, database: { writePreference(key: string, value: unknown): void }): SttEngine {
  database.writePreference('stt', {
    executable: join(dataDir, process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli'),
    model: join(dataDir, 'fixture.bin'), language: 'auto',
  });
  return {
    transcribe: async (_settings, wav) => isPcmWav(wav) && wav.length > 1000
      ? { ok: true, text: TRANSCRIPT } : { ok: false, error: 'audio' },
  };
}

/** Uses Chromium's generated audio device; the app's permission handlers still run. */
export async function checkDictationFlow(chat: BrowserWindow): Promise<boolean> {
  const page = chat.webContents;
  const ready = (condition: string, timeoutMs: number): Promise<boolean> =>
    page.executeJavaScript(`new Promise(resolve => {
      const deadline = Date.now() + ${timeoutMs};
      const poll = () => {
        if (${condition}) resolve(true);
        else if (Date.now() > deadline) resolve(false);
        else setTimeout(poll, 30);
      };
      poll();
    })`);
  await page.executeJavaScript(`document.querySelector('.dictation button')?.click()`, true);
  if (!await ready(`document.querySelector('.dictation')?.dataset.phase === 'recording'`, 5000)) return false;
  // MediaRecorder needs at least one Opus packet to decode.
  await new Promise((resolve) => setTimeout(resolve, 400));
  await page.executeJavaScript(`document.querySelector('.dictation button')?.click()`, true);
  return ready(`document.querySelector('textarea')?.value.includes(${JSON.stringify(TRANSCRIPT)})`, 5000);
}
