import { dialog } from 'electron';
import { STT_IPC, type SttResult, type SttSettings, type SttApi } from '@shared/stt';
import type { IpcRouter } from '../ipc/router';
import type { WindowManager } from '../windows/window-manager';
import { Dictation } from './dictation';
import { WhisperEngine, type SttEngine } from './whisper';

interface Preferences {
  readPreference(key: string): unknown;
  writePreference(key: string, value: unknown): void;
}

export function registerDictation(
  router: IpcRouter, windows: WindowManager, database: Preferences, engine: SttEngine = new WhisperEngine(),
): Dictation {
  const stt = new Dictation({
    engine,
    read: () => database.readPreference('stt'),
    save: (value) => database.writePreference('stt', value),
    pick: async (kind) => {
      const win = windows.chatWindow;
      if (!win || win.isDestroyed()) return;
      const filters = kind === 'model' ? [{ name: 'Whisper model', extensions: ['bin'] }]
        : process.platform === 'win32' ? [{ name: 'whisper-cli.exe', extensions: ['exe'] }] : [];
      const selection = await dialog.showOpenDialog(win, { properties: ['openFile'], filters });
      return selection.canceled ? undefined : selection.filePaths[0];
    },
  });
  router.handle<SttSettings | null>(STT_IPC.sttGet, (_role, args) => args.length === 0 ? stt.getSettings() : null, null);
  router.handle<SttSettings | null>(STT_IPC.sttChoose, (_role, args) => args.length === 1 ? stt.chooseFile(args[0]) : null, null);
  router.handle<SttSettings | null>(STT_IPC.sttLanguage, (_role, args) => args.length === 1 ? stt.setLanguage(args[0]) : null, null);
  router.handle<Awaited<ReturnType<SttApi['begin']>>>(STT_IPC.sttBegin,
    (_role, args) => args.length === 0 ? stt.begin() : { ok: false, error: 'permission' }, { ok: false, error: 'permission' });
  router.handle<SttResult>(STT_IPC.sttTranscribe,
    (_role, args) => args.length === 1 ? stt.transcribe(args[0]) : { ok: false, error: 'audio' }, { ok: false, error: 'failed' });
  router.on(STT_IPC.sttCancel, (_role, args) => { if (!args.length) stt.cancel(); });
  return stt;
}
