import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeStatus,
  type ElectionStatus,
  type LiveSnapshot,
  type PublicConfig,
  type PublicElection,
} from '@quorum/shared';
import { ApiError, api } from './api';

/** Reloj que se actualiza en intervalos; `offsetMs` corrige la diferencia con el servidor. */
export function useNow(offsetMs = 0, intervalMs = 250): number {
  const [now, setNow] = useState(() => Date.now() + offsetMs);
  useEffect(() => {
    setNow(Date.now() + offsetMs);
    const t = setInterval(() => setNow(Date.now() + offsetMs), intervalMs);
    return () => clearInterval(t);
  }, [offsetMs, intervalMs]);
  return now;
}

export interface LiveElection {
  election: PublicElection | null;
  /** Estado calculado con el reloj corregido (cambia al instante, sin esperar al servidor). */
  status: ElectionStatus;
  offsetMs: number;
  error: ApiError | null;
  loading: boolean;
  refresh: () => Promise<void>;
}

/**
 * Carga una votación pública y la mantiene al día:
 * - Consultas cada 5 s para la participación en vivo.
 * - Recarga completa cuando el reloj cruza un límite (apertura / cierre).
 */
export function useLiveElection(slug: string | undefined): LiveElection {
  const [election, setElection] = useState<PublicElection | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [offsetMs, setOffsetMs] = useState(0);
  const now = useNow(offsetMs, 500);

  const load = useCallback(async () => {
    if (!slug) return;
    try {
      const data = await api.publicElection(slug);
      setOffsetMs(Date.parse(data.serverTime) - Date.now());
      setElection(data);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'Error inesperado'));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    setElection(null);
    setLoading(true);
    void load();
  }, [load]);

  // Participación en vivo: consulta cada 5 s mientras la pestaña está visible.
  useEffect(() => {
    if (!slug || !election) return;
    let stopped = false;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const snap = await api.live(slug);
        if (stopped) return;
        setOffsetMs(Date.parse(snap.serverTime) - Date.now());
        setElection((prev) =>
          prev
            ? { ...prev, usedCodes: snap.usedCodes, totalCodes: snap.totalCodes, closedAt: snap.closedAt, status: snap.status }
            : prev,
        );
      } catch {
        /* se reintenta en el siguiente ciclo */
      }
    };
    const timer = setInterval(tick, 5000);
    const onVisible = () => !document.hidden && void tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // Se reinicia solo si cambia la votación, no en cada actualización.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, election?.slug]);

  const status: ElectionStatus = election
    ? computeStatus(election.startsAt, election.endsAt, election.closedAt, now)
    : 'scheduled';

  // Si el reloj cruzó un límite, recargar para traer el estado oficial.
  const lastStatus = useRef<ElectionStatus | null>(null);
  useEffect(() => {
    if (!election) return;
    if (lastStatus.current && lastStatus.current !== status) {
      const t = setTimeout(() => void load(), 400);
      lastStatus.current = status;
      return () => clearTimeout(t);
    }
    lastStatus.current = status;
  }, [status, election, load]);

  return { election, status, offsetMs, error, loading, refresh: load };
}

export function useDocumentTitle(title: string) {
  useEffect(() => {
    const prev = document.title;
    document.title = title;
    return () => {
      document.title = prev;
    };
  }, [title]);
}

let configCache: Promise<PublicConfig> | null = null;

/** Datos públicos del servidor (contacto del operador, si hay correo). Se pide una sola vez. */
export function usePublicConfig(): PublicConfig | null {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  useEffect(() => {
    configCache ??= api.config().catch(() => ({ contactEmail: null, operatorName: null, emailEnabled: false }));
    let alive = true;
    void configCache.then((c) => alive && setConfig(c));
    return () => {
      alive = false;
    };
  }, []);
  return config;
}
