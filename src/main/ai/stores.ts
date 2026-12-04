import {
  DEFAULT_AI_SETTINGS,
  parseAiSettingsPatch,
  type AiSettings,
  type ConversationMessage,
} from '@shared/ai';
import { CHAT_MESSAGE_MAX_LENGTH } from '@shared/ipc';
import { MAX_STORED_MESSAGES } from './conversation';
import { log } from '../log';

const CONVERSATION_VERSION = 1;
/** An answer can be much longer than a question, but not unbounded. */
const MAX_STORED_MESSAGE_CHARS = Math.max(CHAT_MESSAGE_MAX_LENGTH, 200_000);

export interface SettingsStore {
  load(): Promise<AiSettings>;
  /** Opt-out erases stored history; opt-in commits the current session with the new flag. */
  save(settings: AiSettings, historyOnOptIn?: readonly ConversationMessage[]): Promise<void>;
}

export interface ConversationStore {
  load(): Promise<ConversationMessage[]>;
  save(messages: readonly ConversationMessage[]): Promise<void>;
  clear(): Promise<void>;
}

/** Unknown or invalid values fall back to their defaults, one field at a time. */
export function parseStoredSettings(value: unknown): AiSettings {
  const settings: AiSettings = { ...DEFAULT_AI_SETTINGS };
  if (typeof value !== 'object' || value === null) return settings;
  for (const [key, raw] of Object.entries(value)) {
    const parsed = parseAiSettingsPatch({ [key]: raw });
    if (parsed.ok) Object.assign(settings, parsed.patch);
    else log.warn('ignored invalid stored setting');
  }
  return settings;
}

/**
 * The file is outside the app's control, so it is validated like any input.
 * In particular only user/assistant roles load: an edited file must not be
 * able to plant a system message in the prompt.
 */
export function parseStoredConversation(value: unknown): ConversationMessage[] | null {
  if (typeof value !== 'object' || value === null) return null;
  const { version, messages } = value as { version?: unknown; messages?: unknown };
  if (version !== CONVERSATION_VERSION || !Array.isArray(messages)) return null;
  const parsed: ConversationMessage[] = [];
  for (const entry of messages.slice(-MAX_STORED_MESSAGES) as unknown[]) {
    if (typeof entry !== 'object' || entry === null) return null;
    const { role, content, at, cancelled } = entry as Record<string, unknown>;
    if (role !== 'user' && role !== 'assistant') return null;
    if (typeof content !== 'string' || content.length > MAX_STORED_MESSAGE_CHARS) return null;
    if (typeof at !== 'string' || Number.isNaN(Date.parse(at))) return null;
    parsed.push({ role, content, at, ...(cancelled === true ? { cancelled: true } : {}) });
  }
  return parsed;
}
