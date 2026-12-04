import { STT_SECONDS, isPcmWav, isSttLanguage, type SttFile, type SttResult, type SttSettings } from '@shared/stt';
import { readSttSettings, isSttPath, type SttEngine } from './whisper';

interface DictationDeps {
  engine: SttEngine;
  read(): unknown;
  save(settings: SttSettings): void;
  pick(kind: SttFile): Promise<string | undefined>;
}

export class Dictation {
  private settings: SttSettings;
  private recording: { start: number; settings: SttSettings } | null = null;
  private recognition: AbortController | null = null;

  constructor(private readonly deps: DictationDeps) {
    this.settings = readSttSettings(deps.read());
  }

  getSettings(): SttSettings {
    return { ...this.settings };
  }

  private update(patch: Partial<SttSettings>): SttSettings {
    const next = { ...this.settings, ...patch };
    this.deps.save(next);
    this.settings = next;
    return this.getSettings();
  }

  async chooseFile(kind: unknown): Promise<SttSettings | null> {
    if (kind !== 'executable' && kind !== 'model') return null;
    const path = await this.deps.pick(kind);
    if (!path) return this.getSettings();
    return isSttPath(path, kind) ? this.update({ [kind]: path }) : null;
  }

  setLanguage(value: unknown): SttSettings | null {
    return isSttLanguage(value) ? this.update({ language: value }) : null;
  }

  begin(): { ok: true } | { ok: false; error: 'busy' | 'setup' } {
    if (this.recognition) return { ok: false, error: 'busy' };
    if (!this.settings.executable || !this.settings.model) return { ok: false, error: 'setup' };
    this.recording = { start: Date.now(), settings: this.getSettings() };
    return { ok: true };
  }

  /** Open just long enough for getUserMedia after the chat's record gesture. */
  canRequestMicrophone(): boolean {
    return !!this.recording && Date.now() - this.recording.start <= 15_000;
  }

  async transcribe(audio: unknown): Promise<SttResult> {
    const recording = this.recording;
    this.recording = null;
    if (!recording || Date.now() - recording.start > (STT_SECONDS + 30) * 1000) {
      return { ok: false, error: 'permission' };
    }
    if (!isPcmWav(audio)) return { ok: false, error: 'audio' };
    if (this.recognition) return { ok: false, error: 'busy' };
    const controller = new AbortController();
    this.recognition = controller;
    try {
      return await this.deps.engine.transcribe(recording.settings, audio, controller.signal);
    } catch {
      return { ok: false, error: 'failed' };
    } finally {
      this.recognition = null;
    }
  }

  cancel(): void {
    this.recording = null;
    this.recognition?.abort();
  }
}

/** Both Electron permission checks and requests pass through this policy. */
export function allowsMicrophone(
  recording: boolean, chatWindow: boolean, trustedFrame: boolean,
  permission: string, mediaTypes: readonly string[],
): boolean {
  return recording && chatWindow && trustedFrame && permission === 'media' &&
    mediaTypes.length === 1 && mediaTypes[0] === 'audio';
}
