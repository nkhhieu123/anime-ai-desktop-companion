import { useEffect, useState } from 'react';
import type { Translator } from '@shared/i18n';
import type { SttFile, SttLanguage, SttSettings } from '@shared/stt';

export function DictationFields({ t }: { t: Translator }) {
  const [settings, setSettings] = useState<SttSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let mounted = true;
    void window.companion.stt.getSettings().then((value) => {
      if (mounted) {
        setSettings(value);
        setError(!value);
      }
    });
    return () => { mounted = false; };
  }, []);
  const update = async (request: Promise<SttSettings | null>) => {
    setBusy(true);
    try {
      const next = await request;
      setError(!next);
      if (next) setSettings(next);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <fieldset className="desktop-settings" disabled={busy || !settings}>
      <legend>{t('stt.title')}</legend>
      <p className="field-hint">{t('stt.setupHint')}</p>
      {(['executable', 'model'] as const).map((kind: SttFile) => (
        <div className="settings-field" key={kind}>
          <button type="button" className="secondary-button"
            onClick={() => void update(window.companion.stt.chooseFile(kind))}>
            {t(`stt.choose.${kind}`)}
          </button>
          {settings?.[kind] && <span className="field-hint">{settings[kind]}</span>}
        </div>
      ))}
      <div className="settings-field">
        <label htmlFor="stt-language">{t('stt.language')}</label>
        <select id="stt-language" value={settings?.language ?? 'auto'}
          onChange={(event) => void update(window.companion.stt.setLanguage(event.target.value as SttLanguage))}>
          <option value="auto">{t('stt.auto')}</option>
          <option value="vi">{t('settings.languageVi')}</option>
          <option value="en">{t('settings.languageEn')}</option>
        </select>
      </div>
      {error && <p role="alert" className="field-error">{t('stt.error.setup')}</p>}
    </fieldset>
  );
}
