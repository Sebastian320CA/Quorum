export type Lang = 'es' | 'en';

const STORAGE_KEY = 'quorum:lang';
export const LANGS: Lang[] = ['es', 'en'];

function detect(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'es' || saved === 'en') return saved;
  } catch {
    /* modo privado */
  }
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

let current: Lang = detect();

/** Idioma actual (lo usa también la capa de red, fuera de React). */
export const getLang = (): Lang => current;

export function setLang(lang: Lang) {
  current = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* noop */
  }
}
