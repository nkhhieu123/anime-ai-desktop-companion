export const STT_RATE = 16_000;
export const STT_IPC = {
  sttGet: 'stt:get', sttChoose: 'stt:choose-file', sttLanguage: 'stt:language',
  sttBegin: 'stt:begin', sttTranscribe: 'stt:transcribe', sttCancel: 'stt:cancel',
} as const;
export const STT_SECONDS = 60;
export const MAX_WAV_BYTES = 44 + 2 * STT_RATE * STT_SECONDS;
export type SttLanguage = 'auto' | 'vi' | 'en';
export type SttFile = 'executable' | 'model';
export type SttError = 'setup' | 'permission' | 'audio' | 'failed' | 'empty' | 'timeout' | 'cancelled' | 'busy';
export type SttResult = { ok: true; text: string } | { ok: false; error: SttError };
export interface SttSettings {
  executable: string;
  model: string;
  language: SttLanguage;
}

export interface SttApi {
  getSettings(): Promise<SttSettings | null>;
  chooseFile(kind: SttFile): Promise<SttSettings | null>;
  setLanguage(language: SttLanguage): Promise<SttSettings | null>;
  begin(): Promise<{ ok: true } | { ok: false; error: SttError }>;
  transcribe(wav: Uint8Array): Promise<SttResult>;
  cancel(): void;
}

export function isSttLanguage(value: unknown): value is SttLanguage {
  return value === 'auto' || value === 'vi' || value === 'en';
}

/** The renderer sends exactly this minimal PCM WAVE layout over IPC. */
export function encodeWav(samples: Float32Array): Uint8Array<ArrayBuffer> {
  if (!samples.length || samples.length > STT_RATE * STT_SECONDS) throw new RangeError('audio length');
  const bytes = new Uint8Array(44 + 2 * samples.length);
  const view = new DataView(bytes.buffer);
  const tag = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i);
  };
  tag(0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, STT_RATE, true);
  view.setUint32(28, STT_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, bytes.length - 44, true);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
  }
  return bytes;
}

export function isPcmWav(value: unknown): value is Uint8Array {
  if (!(value instanceof Uint8Array) || value.length < 46 || value.length > MAX_WAV_BYTES || value.length % 2) return false;
  const v = new DataView(value.buffer, value.byteOffset, value.byteLength);
  return v.getUint32(0) === 0x52494646 && v.getUint32(4, true) === value.length - 8 &&
    v.getUint32(8) === 0x57415645 && v.getUint32(12) === 0x666d7420 && v.getUint32(16, true) === 16 &&
    v.getUint16(20, true) === 1 && v.getUint16(22, true) === 1 && v.getUint32(24, true) === STT_RATE &&
    v.getUint32(28, true) === STT_RATE * 2 && v.getUint16(32, true) === 2 && v.getUint16(34, true) === 16 &&
    v.getUint32(36) === 0x64617461 && v.getUint32(40, true) === value.length - 44;
}
