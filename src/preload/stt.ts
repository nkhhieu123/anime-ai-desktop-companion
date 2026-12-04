import { ipcRenderer } from 'electron';
import { MAX_WAV_BYTES, STT_IPC, type SttApi } from '@shared/stt';

export const dictationApi: SttApi = {
  getSettings: () => ipcRenderer.invoke(STT_IPC.sttGet),
  chooseFile: (kind) => ipcRenderer.invoke(STT_IPC.sttChoose, kind),
  setLanguage: (language) => ipcRenderer.invoke(STT_IPC.sttLanguage, language),
  begin: () => {
    // Main/preload share a Node tsconfig; this isolated world also has Chromium's navigator.
    const { userActivation } = navigator as Navigator & { userActivation?: { isActive: boolean } };
    if (!userActivation?.isActive) return Promise.resolve({ ok: false, error: 'permission' });
    return ipcRenderer.invoke(STT_IPC.sttBegin);
  },
  transcribe: (wav) => {
    if (!(wav instanceof Uint8Array) || wav.length > MAX_WAV_BYTES) return Promise.resolve({ ok: false, error: 'audio' });
    return ipcRenderer.invoke(STT_IPC.sttTranscribe, wav);
  },
  cancel: () => ipcRenderer.send(STT_IPC.sttCancel),
};
