import { useEffect, useState } from 'react';
import type { Translator } from '@shared/i18n';
import type { TtsSettings, TtsVoice } from '@shared/tts';
import { useSpeechStatus } from '../speech';

export function SpeechFields({ t }: { t: Translator }) {
  const [settings, setSettings] = useState<TtsSettings | null>(null);
  const [voices, setVoices] = useState<TtsVoice[] | null>(null);
  const [error, setError] = useState(false);
  const status = useSpeechStatus();
  useEffect(() => {
    void window.companion.tts.getSettings().then(setSettings);
    void window.companion.tts.listVoices().then(result => setVoices(result.ok ? result.voices : []));
  }, []);
  if (!settings) return null;
  const save = async (patch: Partial<TtsSettings>) => {
    const next = await window.companion.tts.updateSettings(patch);
    setError(!next);
    if (next) setSettings(next);
  };
  return <fieldset className="desktop-settings">
    <legend>{t('speech.title')}</legend>
    <label><input type="checkbox" checked={settings.autoRead} onChange={e => void save({ autoRead: e.target.checked })} /> {t('speech.auto')}</label>
    <label className="settings-field">{t('speech.voice')}
      <select value={settings.voice} onChange={e => void save({ voice: e.target.value })}>
        <option value="">{t('speech.default')}</option>
        {voices?.map(v => <option key={v.name} value={v.name}>{v.name} ({v.locale})</option>)}
      </select>
    </label>
    {(['rate', 'volume'] as const).map(key => <label key={key} className="settings-field">
      {t(key === 'rate' ? 'speech.rate' : 'speech.volume')} ({settings[key]})
      <input type="range" min={key === 'rate' ? -10 : 0} max={key === 'rate' ? 10 : 100} value={settings[key]}
        onChange={e => void save({ [key]: Number(e.target.value) })}/>
    </label>)}
    {(voices?.length === 0 || status.issue) && <p role="status">{t(status.issue === 'voice-fallback' ? 'speech.fallback' : 'speech.noVoice')}</p>}
    {error && <p role="alert">{t('settings.saveError')}</p>}
  </fieldset>;
}
