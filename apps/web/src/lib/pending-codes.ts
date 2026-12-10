// Los códigos solo se muestran una vez. Mientras el organizador no confirme que los guardó,
// se conservan en sessionStorage (solo esta pestaña) para no perderlos si recarga la página.
const key = (id: string) => `quorum:pending-codes:${id}`;

export function savePendingCodes(id: string, codes: string[]) {
  try {
    const prev = loadPendingCodes(id);
    sessionStorage.setItem(key(id), JSON.stringify([...prev, ...codes]));
  } catch {
    /* noop */
  }
}

export function loadPendingCodes(id: string): string[] {
  try {
    const raw = sessionStorage.getItem(key(id));
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function clearPendingCodes(id: string) {
  try {
    sessionStorage.removeItem(key(id));
  } catch {
    /* noop */
  }
}
