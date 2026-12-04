export const MAX_NOTES = 32;
export const MAX_NOTE_LENGTH = 300;

export interface MemoryNote { id: string; text: string }
export interface MemoryState { enabled: boolean; useInChat: boolean; notes: MemoryNote[] }
export type MemoryAction =
  | { action: 'enable' | 'useInChat'; value: boolean }
  | { action: 'add'; text: string }
  | { action: 'edit'; id: string; text: string }
  | { action: 'remove'; id: string }
  | { action: 'clear' };

export interface AvatarPack { name: string; idle: string; speaking?: string }
export interface StartupState { supported: boolean; enabled: boolean }
export type FileResult = 'done' | 'cancelled' | 'failed';

export interface PersonalApi {
  memory(): Promise<MemoryState | null>;
  changeMemory(action: MemoryAction): Promise<MemoryState | null>;
  exportMemory(): Promise<FileResult>;
  startup(): Promise<StartupState | null>;
  setStartup(enabled: boolean): Promise<StartupState | null>;
  avatar(): Promise<AvatarPack | null>;
  pickAvatar(): Promise<FileResult>;
  resetAvatar(): Promise<boolean>;
  onAvatarChanged(listener: (pack: AvatarPack | null) => void): () => void;
}

export const PERSONAL_IPC = {
  memoryRead: 'memory:read', memoryChange: 'memory:change', memoryExport: 'memory:export',
  startupRead: 'startup:read', startupChange: 'startup:change',
  packRead: 'pack:read', packPick: 'pack:pick', packReset: 'pack:reset',
} as const;

export const PERSONAL_ROLES = {
  [PERSONAL_IPC.memoryRead]: ['chat'], [PERSONAL_IPC.memoryChange]: ['chat'], [PERSONAL_IPC.memoryExport]: ['chat'],
  [PERSONAL_IPC.startupRead]: ['chat'], [PERSONAL_IPC.startupChange]: ['chat'],
  [PERSONAL_IPC.packRead]: ['chat', 'avatar'], [PERSONAL_IPC.packPick]: ['chat'], [PERSONAL_IPC.packReset]: ['chat'],
} as const;

export const PACK_CHANGED = 'pack:changed';
