// El código del votante se guarda solo en esta pestaña (sessionStorage) mientras vota.
const key = (slug: string) => `quorum:code:${slug}`;

export const saveVoterCode = (slug: string, code: string) => {
  try {
    sessionStorage.setItem(key(slug), code);
  } catch {
    /* modo privado: se ignora */
  }
};

export const loadVoterCode = (slug: string): string | null => {
  try {
    return sessionStorage.getItem(key(slug));
  } catch {
    return null;
  }
};

export const clearVoterCode = (slug: string) => {
  try {
    sessionStorage.removeItem(key(slug));
  } catch {
    /* noop */
  }
};
