export interface DesktopSettings {
  uiLanguage: 'system' | 'vi-VN' | 'en-US';
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  hardwareAcceleration: boolean;
  avatarScale: 75 | 100 | 125;
}

export const DEFAULT_DESKTOP_SETTINGS: Readonly<DesktopSettings> = {
  uiLanguage: 'system',
  logLevel: 'info',
  hardwareAcceleration: true,
  avatarScale: 100,
};

export type DesktopSettingsUpdate =
  | { ok: true; settings: DesktopSettings }
  | { ok: false; field: string };

export function applyDesktopPatch(current: DesktopSettings, value: unknown): DesktopSettingsUpdate {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, field: '*' };
  }
  const next = { ...current };
  for (const [field, raw] of Object.entries(value)) {
    if (field === 'uiLanguage' && (raw === 'system' || raw === 'vi-VN' || raw === 'en-US')) {
      next.uiLanguage = raw;
    } else if (field === 'logLevel' && (raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error')) {
      next.logLevel = raw;
    } else if (field === 'hardwareAcceleration' && typeof raw === 'boolean') {
      next.hardwareAcceleration = raw;
    } else if (field === 'avatarScale' && (raw === 75 || raw === 100 || raw === 125)) {
      next.avatarScale = raw;
    } else {
      return { ok: false, field };
    }
  }
  return { ok: true, settings: next };
}

export function readDesktopSettings(raw: unknown): DesktopSettings {
  let settings = { ...DEFAULT_DESKTOP_SETTINGS };
  if (raw && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw)) {
      const result = applyDesktopPatch(settings, { [key]: value });
      if (result.ok) settings = result.settings;
    }
  }
  return settings;
}
