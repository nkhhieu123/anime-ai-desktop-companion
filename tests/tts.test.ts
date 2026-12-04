import { describe, expect, it, vi } from 'vitest';
import { chooseVoice, DEFAULT_TTS_SETTINGS, patchTtsSettings, TTS_IDLE, type TtsVoice } from '@shared/tts';
import { SapiTtsEngine, type TtsEngine } from '../src/main/voice/tts-engine';
import { TtsService } from '../src/main/voice/tts-service';

const voices = [
  { name: 'US', locale: 'en-US' }, { name: 'GB', locale: 'en-GB' }, { name: 'VI', locale: 'vi-VN' },
];

describe('speech output', () => {
  function setup(engine: TtsEngine = { speak: vi.fn(async () => {}), listVoices: async () => voices, stop: vi.fn() }) {
    const deps = { load: () => undefined, save: vi.fn(), emit: vi.fn(), engine };
    return { service: new TtsService(deps), ...deps };
  }

  it('prefers an installed selection, then exact locale, related locale and available fallback', () => {
    expect(chooseVoice(voices, 'VI', 'en-GB')?.name).toBe('VI');
    expect(chooseVoice(voices, 'gone', 'en-GB')?.name).toBe('GB');
    expect(chooseVoice(voices, '', 'vi')?.name).toBe('VI');
    expect(chooseVoice(voices, '', 'fr-FR')?.name).toBe('US');
    expect(chooseVoice([], '', 'vi-VN')).toBeUndefined();
  });

  it('validates configuration and persists it only on successful updates', async () => {
    const { service, save } = setup();
    expect(service.updateSettings({ autoRead: true, rate: -2, volume: 0 })).toEqual({
      ...DEFAULT_TTS_SETTINGS, autoRead: true, rate: -2, volume: 0,
    });
    for (const patch of [{ rate: -11 }, { volume: 101 }, { voice: 'x\n' }, { volume: 0.5 }, { engine: 'x' }, []]) {
      expect(patchTtsSettings(DEFAULT_TTS_SETTINGS, patch)).toBeNull();
    }
    expect(service.updateSettings({ autoRead: 'yes' })).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('reads automatically only after opt-in and passes Unicode text verbatim', async () => {
    const { service, engine, emit } = setup();
    const text = 'Xin chào! <example> "$voice" \'Xin chào\' & (1 + 2)';
    await service.read(text, 'en-US', true);
    expect(engine.speak).not.toHaveBeenCalled();
    service.updateSettings({ autoRead: true });
    await service.read(text, 'en-US', true);
    expect(engine.speak).toHaveBeenCalledWith(text, { voice: 'VI', rate: 0, volume: 80 });
    expect(emit.mock.calls.map(([status]) => status.phase)).toEqual(['loading', 'speaking', 'idle']);
  });

  it('warns when it substitutes a voice and handles missing voices or unavailable SAPI', async () => {
    const engine = { speak: vi.fn(async () => {}), listVoices: vi.fn(async () => voices.slice(0, 1)), stop: vi.fn() };
    const { service } = setup(engine);
    await service.read('Xin chào', 'vi-VN');
    expect(service.getStatus()).toMatchObject({ issue: 'voice-fallback', voice: 'US' });
    engine.listVoices.mockResolvedValueOnce([]);
    await service.read('Xin chào', 'vi-VN');
    expect(service.getStatus().issue).toBe('no-voices');
    engine.listVoices.mockRejectedValueOnce(new Error('unavailable'));
    await service.read('Xin chào', 'vi-VN');
    expect(service.getStatus().issue).toBe('unavailable');
    expect(engine.speak).toHaveBeenCalledTimes(1);
  });

  it('cancels even while enumerating voices and ignores stale results', async () => {
    let deliver!: (voices: TtsVoice[]) => void;
    const pending = new Promise<TtsVoice[]>((resolve) => { deliver = resolve; });
    const engine = { speak: vi.fn(async () => {}), listVoices: () => pending, stop: vi.fn() };
    const { service } = setup(engine);
    const read = service.read('Hello', 'en-US');
    service.stop();
    deliver(voices);
    await read;
    expect(engine.speak).not.toHaveBeenCalled();
    expect(service.getStatus()).toEqual(TTS_IDLE);
  });
});

// Opt-in because Windows build hosts do not all have a working desktop SAPI voice.
it.skipIf(process.platform !== 'win32' || process.env.TTS_LIVE !== '1')('lists real SAPI voices and silently synthesizes literal Unicode text', async () => {
  const engine = new SapiTtsEngine('silent');
  try {
    const installed = await engine.listVoices();
    expect(installed.length).toBeGreaterThan(0);
    await engine.speak("Xin chào. 'quoted'; $HOME & <break/>", { voice: installed[0]!.name, rate: 10, volume: 0 });
  } finally {
    engine.dispose();
  }
}, 40_000);
