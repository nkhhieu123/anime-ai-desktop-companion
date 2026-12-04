/// <reference types="vite/client" />
import en from './locales/en-US.json';

/**
 * UI translations. Adding a language = adding a JSON file with the same keys
 * as en-US.json. Missing keys fall back to en-US,
 * then to the key itself, so a partial translation never breaks the UI.
 */
export type Messages = typeof en;
export type MessageKey = keyof Messages;

export const FALLBACK_LOCALE = 'en-US';

const files = import.meta.glob<Partial<Messages>>('./locales/*.json', { eager: true, import: 'default' });
const catalogs: Record<string, Partial<Messages>> = Object.fromEntries(
  Object.entries(files).map(([path, messages]) => [path.slice('./locales/'.length, -'.json'.length), messages]),
);

export const SUPPORTED_UI_LOCALES = Object.keys(catalogs);

/** Map any BCP-47 tag (e.g. "vi", "en-GB") to a supported UI locale. */
export function resolveUiLocale(requested: string | undefined | null): string {
  if (!requested) return FALLBACK_LOCALE;
  const tag = requested.trim().replace('_', '-').toLowerCase();
  const exact = SUPPORTED_UI_LOCALES.find((l) => l.toLowerCase() === tag);
  if (exact) return exact;
  const language = tag.split('-')[0];
  return SUPPORTED_UI_LOCALES.find((l) => l.toLowerCase().split('-')[0] === language) ?? FALLBACK_LOCALE;
}

export type Translator = (key: MessageKey, params?: Record<string, string | number>) => string;

export function createTranslator(
  locale: string,
  extraCatalogs: Record<string, Partial<Messages>> = {},
): Translator {
  const all = { ...catalogs, ...extraCatalogs };
  const availableLocale = Object.hasOwn(all, locale) ? locale : resolveUiLocale(locale);
  const primary = all[availableLocale] ?? {};
  const numberFormat = new Intl.NumberFormat(availableLocale);

  return (key, params) => {
    const template = primary[key] || en[key] || key;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name: string) => {
      const value = params[name];
      if (value === undefined) return match;
      return typeof value === 'number' ? numberFormat.format(value) : value;
    });
  };
}

// Use one pair per locale even when a streaming reply redraws a long history.
const calendarFormats = Object.fromEntries(SUPPORTED_UI_LOCALES.map((locale) => [locale, {
  time: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }),
  date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }),
}] as const));

export function formatTime(date: Date, locale: string): string {
  return calendarFormats[resolveUiLocale(locale)]!.time.format(date);
}

export function formatDate(date: Date, locale: string): string {
  return calendarFormats[resolveUiLocale(locale)]!.date.format(date);
}
