export interface TtsVoice {
  name: string;
  locale: string;
}

export interface TtsSettings {
  autoRead: boolean;
  voice: string;
  rate: number;
  volume: number;
}

export const DEFAULT_TTS_SETTINGS: Readonly<TtsSettings> = {
  autoRead: false, voice: '', rate: 0, volume: 80,
};

export interface TtsStatus {
  phase: 'idle' | 'loading' | 'speaking';
  issue: 'no-voices' | 'unavailable' | 'voice-fallback' | null;
  voice: string;
}

export const TTS_IDLE: TtsStatus = { phase: 'idle', issue: null, voice: '' };
export type TtsVoicesResult = { ok: true; voices: TtsVoice[] } | { ok: false };

export interface TtsApi {
  getSettings(): Promise<TtsSettings | null>;
  updateSettings(patch: Partial<TtsSettings>): Promise<TtsSettings | null>;
  listVoices(): Promise<TtsVoicesResult>;
  readLatest(): void;
  stop(): void;
  getStatus(): Promise<TtsStatus>;
  onStatus(listener: (value: TtsStatus) => void): () => void;
}

export function patchTtsSettings(current: TtsSettings, patch: unknown): TtsSettings | null {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return null;
  const next = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'autoRead' && typeof value === 'boolean') next.autoRead = value;
    else if (key === 'voice' && typeof value === 'string' && value.length <= 256 && !/[\p{Cc}]/u.test(value)) next.voice = value;
    else if (key === 'rate' && typeof value === 'number' && Number.isInteger(value) && value >= -10 && value <= 10) next.rate = value;
    else if (key === 'volume' && typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100) next.volume = value;
    else return null;
  }
  return next;
}

export function chooseVoice(voices: TtsVoice[], preferred: string, locale: string): TtsVoice | undefined {
  const tag = locale.toLowerCase();
  return voices.find((voice) => voice.name === preferred)
    ?? voices.find((voice) => voice.locale.toLowerCase() === tag)
    ?? voices.find((voice) => voice.locale.toLowerCase().split('-')[0] === tag.split('-')[0])
    ?? voices[0];
}
