import { describe, expect, it } from 'vitest';
import { applyDesktopPatch, DEFAULT_DESKTOP_SETTINGS, readDesktopSettings } from '@shared/desktop';

describe('desktop settings', () => {
  it('restores valid preferences independently of corrupt or obsolete fields', () => {
    expect(readDesktopSettings({
      uiLanguage: 'vi-VN', hardwareAcceleration: false, logLevel: 'verbose', obsolete: true,
    })).toEqual({ ...DEFAULT_DESKTOP_SETTINGS, uiLanguage: 'vi-VN', hardwareAcceleration: false });
  });

  it.each([
    { uiLanguage: 'system', hardwareAcceleration: 'false' }, { avatarScale: 0 },
    { uiLanguage: 'unsupported' }, { logLevel: 'trace' }, { unexpected: 1 }, null, [],
  ])('rejects the whole invalid update %j', (patch) => {
    expect(applyDesktopPatch(DEFAULT_DESKTOP_SETTINGS, patch).ok).toBe(false);
  });

  it('keeps unrelated options when changing scale', () => {
    const settings = { ...DEFAULT_DESKTOP_SETTINGS, hardwareAcceleration: false };
    expect(applyDesktopPatch(settings, { avatarScale: 125 })).toEqual({
      ok: true, settings: { ...settings, avatarScale: 125 },
    });
    expect(settings.avatarScale).toBe(100);
  });
});
