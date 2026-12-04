import { useEffect, useMemo, useState } from 'react';
import type { DesktopSettings } from '@shared/desktop';
import { createTranslator, resolveUiLocale } from '@shared/i18n';

/** Both windows follow the same preferences, including changes made while open. */
export function useDesktopPreferences() {
  const [desktop, setDesktop] = useState<DesktopSettings | null>(null);
  useEffect(() => {
    let acceptInitial = true;
    const unsubscribe = window.companion.desktop.onChanged((settings) => {
      acceptInitial = false;
      setDesktop(settings);
    });
    void window.companion.desktop.getSettings().then((settings) => {
      if (acceptInitial) setDesktop(settings);
    });
    return () => {
      acceptInitial = false;
      unsubscribe();
    };
  }, []);

  const locale = resolveUiLocale(
    !desktop || desktop.uiLanguage === 'system' ? navigator.language : desktop.uiLanguage,
  );
  const t = useMemo(() => createTranslator(locale), [locale]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = t('app.name');
  }, [locale, t]);
  return { desktop, locale, t };
}
