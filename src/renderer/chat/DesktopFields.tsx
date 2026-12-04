import { useState } from 'react';
import type { DesktopSettings } from '@shared/desktop';
import type { Translator } from '@shared/i18n';

interface DesktopFieldsProps {
  settings: DesktopSettings;
  locale: string;
  t: Translator;
}

export function DesktopFields({ settings, locale, t }: DesktopFieldsProps) {
  const [pending, setPending] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const update = async (patch: Partial<DesktopSettings>) => {
    setSaveFailed(false);
    setPending(true);
    try {
      const result = await window.companion.desktop.updateSettings(patch);
      setSaveFailed(!result.ok);
    } catch {
      setSaveFailed(true);
    } finally {
      setPending(false);
    }
  };
  const percent = new Intl.NumberFormat(locale, { style: 'percent' });

  return (
    <fieldset className="desktop-settings" disabled={pending}>
      <legend>{t('settings.desktop')}</legend>
      <div className="settings-field">
        <label htmlFor="ui-language">{t('settings.uiLanguage')}</label>
        <select
          id="ui-language"
          value={settings.uiLanguage}
          onChange={(event) => void update({ uiLanguage: event.target.value as DesktopSettings['uiLanguage'] })}
        >
          <option value="system">{t('settings.systemLanguage')}</option>
          <option value="vi-VN" lang="vi">Tiếng Việt</option>
          <option value="en-US" lang="en">English</option>
        </select>
      </div>
      <div className="settings-field">
        <label htmlFor="avatar-scale">{t('settings.avatarScale')}</label>
        <select
          id="avatar-scale"
          value={settings.avatarScale}
          onChange={(event) => void update({ avatarScale: Number(event.target.value) as DesktopSettings['avatarScale'] })}
        >
          {[75, 100, 125].map((scale) => <option key={scale} value={scale}>{percent.format(scale / 100)}</option>)}
        </select>
      </div>
      <div className="settings-field">
        <label htmlFor="log-level">{t('settings.logLevel')}</label>
        <select
          id="log-level"
          value={settings.logLevel}
          onChange={(event) => void update({ logLevel: event.target.value as DesktopSettings['logLevel'] })}
        >
          {(['debug', 'info', 'warn', 'error'] as const).map((level) =>
            <option key={level} value={level}>{t(`settings.logLevel.${level}`)}</option>,
          )}
        </select>
      </div>
      <div className="settings-field">
        <label className="checkbox-label">
          <input
            id="hardware-acceleration"
            type="checkbox"
            checked={settings.hardwareAcceleration}
            aria-describedby="hardware-hint"
            onChange={(event) => void update({ hardwareAcceleration: event.target.checked })}
          />
          {t('settings.hardwareAcceleration')}
        </label>
        <p className="field-hint" id="hardware-hint">{t('settings.hardwareRestart')}</p>
      </div>
      {saveFailed && <p className="field-error" role="alert">{t('settings.saveError')}</p>}
    </fieldset>
  );
}
