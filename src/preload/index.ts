import { personalApi } from './personal';
import { dictationApi } from './stt';
import type { TtsStatus } from '@shared/tts';
import { contextBridge, ipcRenderer } from 'electron';
import type { ChatEvent } from '@shared/ai';
import { CHAT_EVENT_CHANNEL, DESKTOP_CHANGED_CHANNEL, IPC, type CompanionApi, type ScreenPoint } from '@shared/ipc';
import type { DesktopSettings } from '@shared/desktop';

/**
 * The renderer's only bridge to the main process. Each method maps to one
 * fixed channel; arguments are copied into fresh plain objects so callers
 * cannot smuggle extra fields or prototypes. Main validates everything again.
 */
const point = (p: ScreenPoint): ScreenPoint => ({ x: Number(p?.x), y: Number(p?.y) });

const api: CompanionApi = {
  personal: personalApi,
  tools: {
    preferences: () => ipcRenderer.invoke(IPC.toolPreferences),
    configure: value => ipcRenderer.invoke(IPC.toolConfigure, value),
    request: text => ipcRenderer.invoke(IPC.toolRequest, text),
    audit: () => ipcRenderer.invoke(IPC.toolAudit),
  },
  stt: dictationApi,
  tts: {
    getSettings: () => ipcRenderer.invoke(IPC.ttsGet),
    updateSettings: (patch) => ipcRenderer.invoke(IPC.ttsUpdate, patch),
    listVoices: () => ipcRenderer.invoke(IPC.ttsList),
    readLatest: () => ipcRenderer.send(IPC.ttsRead),
    stop: () => ipcRenderer.send(IPC.ttsStop),
    getStatus: () => ipcRenderer.invoke(IPC.ttsStatus),
    onStatus: (listener) => {
      const wrapped = (_event: unknown, value: TtsStatus) => listener(value);
      ipcRenderer.on('tts:changed', wrapped);
      return () => ipcRenderer.removeListener('tts:changed', wrapped);
    },
  },
  desktop: {
    getSettings: () => ipcRenderer.invoke(IPC.desktopGet),
    updateSettings: (patch) => ipcRenderer.invoke(IPC.desktopUpdate, patch),
    onChanged: (listener) => {
      const wrapped = (_event: unknown, settings: DesktopSettings) => listener(settings);
      ipcRenderer.on(DESKTOP_CHANGED_CHANNEL, wrapped);
      return () => ipcRenderer.removeListener(DESKTOP_CHANGED_CHANNEL, wrapped);
    },
  },
  avatar: {
    dragStart: (p) => ipcRenderer.send(IPC.avatarDragStart, point(p)),
    dragMove: (p) => ipcRenderer.send(IPC.avatarDragMove, point(p)),
    dragEnd: () => ipcRenderer.send(IPC.avatarDragEnd),
    hide: () => ipcRenderer.send(IPC.avatarHide),
    openChat: () => ipcRenderer.send(IPC.chatOpen),
  },
  chat: {
    send: (request) => ipcRenderer.invoke(IPC.chatSend, { text: String(request?.text ?? '') }),
    cancel: (requestId) => ipcRenderer.send(IPC.chatCancel, String(requestId)),
    getHistory: () => ipcRenderer.invoke(IPC.chatGetHistory),
    clear: () => ipcRenderer.invoke(IPC.chatClear),
    onEvent: (listener) => {
      // The Electron event object stays here; the page only ever sees the payload.
      const wrapped = (_event: unknown, payload: ChatEvent) => listener(payload);
      ipcRenderer.on(CHAT_EVENT_CHANNEL, wrapped);
      return () => ipcRenderer.removeListener(CHAT_EVENT_CHANNEL, wrapped);
    },
    close: () => ipcRenderer.send(IPC.chatClose),
  },
  ai: {
    getSettings: () => ipcRenderer.invoke(IPC.aiGetSettings),
    updateSettings: (patch) => ipcRenderer.invoke(IPC.aiUpdateSettings, patch),
    checkConnection: () => ipcRenderer.invoke(IPC.aiCheckConnection),
  },
  app: {
    getInfo: () => ipcRenderer.invoke(IPC.appGetInfo),
  },
};

contextBridge.exposeInMainWorld('companion', api);
