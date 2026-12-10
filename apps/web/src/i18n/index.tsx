import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { en } from './en';
import { es, type MessageKey } from './es';
import { getLang, setLang as persistLang, LANGS, type Lang } from './lang';

export type { Lang, MessageKey };

const dictionaries: Record<Lang, Record<MessageKey, string>> = { es, en };
const LOCALES: Record<Lang, string> = { es: 'es', en: 'en' };

type Params = Record<string, string | number>;

function interpolate(text: string, params?: Params): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (_, k: string) => (k in params ? String(params[k]) : `{${k}}`));
}

/** Traducción fuera de React (capa de red). */
export function translate(key: MessageKey, params?: Params): string {
  return interpolate(dictionaries[getLang()][key], params);
}

function makeFormat(lang: Lang) {
  const locale = LOCALES[lang];
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const dateOnly = new Intl.DateTimeFormat(locale, { dateStyle: 'long' });
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  return {
    dateTime: (v: string | Date) => dateTime.format(new Date(v)),
    date: (v: string | Date) => dateOnly.format(new Date(v)),
    relative(targetMs: number, nowMs = Date.now()): string {
      const diff = targetMs - nowMs;
      const abs = Math.abs(diff);
      const sign = diff < 0 ? -1 : 1;
      if (abs < 60_000) return rtf.format(sign * Math.round(abs / 1000), 'second');
      if (abs < 3_600_000) return rtf.format(sign * Math.round(abs / 60_000), 'minute');
      if (abs < 86_400_000) return rtf.format(sign * Math.round(abs / 3_600_000), 'hour');
      return rtf.format(sign * Math.round(abs / 86_400_000), 'day');
    },
  };
}

interface I18n {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: MessageKey, params?: Params) => string;
  fmt: ReturnType<typeof makeFormat>;
}

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(getLang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    persistLang(next);
    setLangState(next);
  }, []);

  const value = useMemo<I18n>(
    () => ({
      lang,
      setLang,
      t: (key, params) => interpolate(dictionaries[lang][key], params),
      fmt: makeFormat(lang),
    }),
    [lang, setLang],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useI18n debe usarse dentro de I18nProvider');
  return ctx;
}

/** Texto con **negritas**. */
export function Rich({ k, p }: { k: MessageKey; p?: Params }) {
  const { t } = useI18n();
  const parts = t(k, p).split('**');
  return (
    <>
      {parts.map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : <span key={i}>{part}</span>))}
    </>
  );
}

export function LanguageSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <div className="lang-switch" role="group" aria-label={t('nav.language')}>
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          className={l === lang ? 'active' : ''}
          aria-pressed={l === lang}
          onClick={() => setLang(l)}
          lang={l}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
