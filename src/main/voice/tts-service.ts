import { chooseVoice, DEFAULT_TTS_SETTINGS, patchTtsSettings, TTS_IDLE, type TtsSettings, type TtsStatus, type TtsVoice } from '@shared/tts';
import { detectInputLanguage } from '@shared/input-language';
import type { TtsEngine } from './tts-engine';

interface TtsDependencies {
  engine: TtsEngine;
  load(): unknown;
  save(settings: TtsSettings): void;
  emit(status: TtsStatus): void;
}

export class TtsService {
  private settings: TtsSettings;
  private status = TTS_IDLE;
  private sequence = 0;
  private loadingVoices: Promise<TtsVoice[]> | null = null;

  constructor(private readonly deps: TtsDependencies) {
    this.settings = patchTtsSettings(DEFAULT_TTS_SETTINGS, deps.load()) ?? { ...DEFAULT_TTS_SETTINGS };
  }

  getSettings(): TtsSettings { return { ...this.settings }; }
  getStatus(): TtsStatus { return { ...this.status }; }

  updateSettings(patch: unknown): TtsSettings | null {
    const next = patchTtsSettings(this.settings, patch);
    if (!next) return null;
    this.deps.save(next);
    if (this.settings.autoRead && !next.autoRead) this.stop();
    this.settings = next;
    return this.getSettings();
  }

  listVoices(): Promise<TtsVoice[]> {
    this.loadingVoices ??= this.deps.engine.listVoices().finally(() => { this.loadingVoices = null; });
    return this.loadingVoices;
  }

  private publish(status: TtsStatus): void {
    this.status = status;
    this.deps.emit(status);
  }

  stop(): void {
    ++this.sequence;
    this.deps.engine.stop();
    this.publish(TTS_IDLE);
  }

  async read(text: string, locale: string, automatic = false): Promise<void> {
    if (!text.trim() || (automatic && !this.settings.autoRead)) return;
    const sequence = ++this.sequence;
    this.deps.engine.stop();
    this.publish({ ...TTS_IDLE, phase: 'loading' });
    try {
      const voices = await this.listVoices();
      if (sequence !== this.sequence) return;
      const language = detectInputLanguage(text);
      const target = language === 'vi' ? 'vi-VN' : language === 'en' ? 'en-US' : locale;
      const { voice: preferred, rate, volume } = this.settings;
      const voice = chooseVoice(voices, preferred, target);
      if (!voice) return this.publish({ ...TTS_IDLE, issue: 'no-voices' });
      const fallback = (preferred && voice.name !== preferred) ||
        (!preferred && voice.locale.split('-')[0]?.toLowerCase() !== target.split('-')[0]?.toLowerCase());
      const issue = fallback ? 'voice-fallback' : null;
      this.publish({ phase: 'speaking', voice: voice.name, issue });
      await this.deps.engine.speak(text, { voice: voice.name, rate, volume });
      if (sequence === this.sequence) this.publish({ phase: 'idle', voice: voice.name, issue });
    } catch {
      if (sequence === this.sequence) this.publish({ ...TTS_IDLE, issue: 'unavailable' });
    }
  }
}
