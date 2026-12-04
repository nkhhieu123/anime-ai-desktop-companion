import { PERSONAL_IPC, PERSONAL_ROLES, type PersonalApi } from './personal';
import { TOOL_CHANNELS, type ToolsApi } from './tools';
import { STT_IPC, type SttApi } from './stt';
import type { TtsApi } from './tts';
import type { DesktopSettings, DesktopSettingsUpdate } from './desktop';
import {
  AI_LIMITS,
  type AiSettings,
  type ChatEvent,
  type ConnectionReport,
  type ConversationMessage,
} from './ai';

/**
 * IPC contract shared by main, preload and renderer.
 * Every channel is listed here; main rejects anything else.
 */
export const IPC = {
  ...PERSONAL_IPC,
  ...TOOL_CHANNELS,
  ...STT_IPC,
  ttsGet: 'tts:get',
  ttsUpdate: 'tts:update',
  ttsList: 'tts:voices',
  ttsRead: 'tts:read',
  ttsStop: 'tts:stop',
  ttsStatus: 'tts:status',

  avatarDragStart: 'avatar:drag-start',
  avatarDragMove: 'avatar:drag-move',
  avatarDragEnd: 'avatar:drag-end',
  avatarHide: 'avatar:hide',
  chatOpen: 'chat:open',
  chatClose: 'chat:close',
  chatSend: 'chat:send',
  chatCancel: 'chat:cancel',
  chatGetHistory: 'chat:get-history',
  chatClear: 'chat:clear',
  aiGetSettings: 'ai:get-settings',
  aiUpdateSettings: 'ai:update-settings',
  aiCheckConnection: 'ai:check-connection',
  appGetInfo: 'app:get-info',
  desktopGet: 'desktop:get-settings',
  desktopUpdate: 'desktop:update-settings',
} as const;

export type IpcChannel = (typeof IPC)[keyof typeof IPC];

/** Main to renderer only; renderers can listen but never send on it. */
export const CHAT_EVENT_CHANNEL = 'chat:event';
export const DESKTOP_CHANGED_CHANNEL = 'desktop:changed';

/** Which window is allowed to use a channel. */
export type WindowRole = 'avatar' | 'chat';

export const CHANNEL_ROLES: Record<IpcChannel, readonly WindowRole[]> = {
  ...PERSONAL_ROLES,
  [IPC.avatarDragStart]: ['avatar'],
  [IPC.avatarDragMove]: ['avatar'],
  [IPC.avatarDragEnd]: ['avatar'],
  [IPC.avatarHide]: ['avatar'],
  [IPC.chatOpen]: ['avatar'],
  [IPC.chatClose]: ['chat'],
  [IPC.chatSend]: ['chat'],
  [IPC.chatCancel]: ['chat'],
  [IPC.chatGetHistory]: ['chat'],
  [IPC.chatClear]: ['chat'],
  [IPC.aiGetSettings]: ['chat'],
  [IPC.aiUpdateSettings]: ['chat'],
  [IPC.aiCheckConnection]: ['chat'],
  [IPC.ttsGet]: ['chat'],
  [IPC.ttsUpdate]: ['chat'],
  [IPC.ttsList]: ['chat'],
  [IPC.ttsRead]: ['chat'],
  [IPC.ttsStop]: ['chat'],
  [IPC.ttsStatus]: ['avatar', 'chat'],
  [IPC.sttGet]: ['chat'],
  [IPC.sttChoose]: ['chat'],
  [IPC.sttLanguage]: ['chat'],
  [IPC.sttBegin]: ['chat'],
  [IPC.sttTranscribe]: ['chat'],
  [IPC.sttCancel]: ['chat'],
  [IPC.toolAudit]: ['chat'],
  [IPC.toolRequest]: ['chat'],
  [IPC.toolPreferences]: ['chat'],
  [IPC.toolConfigure]: ['chat'],
  [IPC.appGetInfo]: ['avatar', 'chat'],
  [IPC.desktopGet]: ['avatar', 'chat'],
  [IPC.desktopUpdate]: ['chat'],
};

export interface ScreenPoint {
  x: number;
  y: number;
}

/** Hard cap for any IPC message; the user's own, lower limit lives in AiSettings. */
export const CHAT_MESSAGE_MAX_LENGTH = AI_LIMITS.maxInputChars.max;

export interface ChatRequest {
  text: string;
}

/** The answer itself arrives as ChatEvents with this requestId. */
export type ChatReply =
  | { ok: true; requestId: string }
  | { ok: false; error: 'invalid-input' | 'busy' | 'too-long' | 'internal' };

export type AiSettingsUpdate =
  | { ok: true; settings: AiSettings }
  | { ok: false; field: string };

export interface AppInfo {
  version: string;
  platform: string;
  electron: string;
}

/** The API exposed on `window.companion` by the preload script. */
export interface CompanionApi {
  personal: PersonalApi;
  tools: ToolsApi;
  stt: SttApi;
  tts: TtsApi;
  desktop: {
    getSettings(): Promise<DesktopSettings | null>;
    updateSettings(patch: Partial<DesktopSettings>): Promise<DesktopSettingsUpdate>;
    onChanged(listener: (settings: DesktopSettings) => void): () => void;
  };
  avatar: {
    dragStart(point: ScreenPoint): void;
    dragMove(point: ScreenPoint): void;
    dragEnd(): void;
    hide(): void;
    openChat(): void;
  };
  chat: {
    send(request: ChatRequest): Promise<ChatReply>;
    cancel(requestId: string): void;
    getHistory(): Promise<ConversationMessage[]>;
    clear(): Promise<void>;
    /** Returns the function that stops listening. */
    onEvent(listener: (event: ChatEvent) => void): () => void;
    close(): void;
  };
  ai: {
    getSettings(): Promise<AiSettings | null>;
    updateSettings(patch: Partial<AiSettings>): Promise<AiSettingsUpdate>;
    checkConnection(): Promise<ConnectionReport>;
  };
  app: {
    getInfo(): Promise<AppInfo | null>;
  };
}
