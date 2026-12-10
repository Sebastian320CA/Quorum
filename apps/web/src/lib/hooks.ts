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
 * - EventSource (SSE) para la participación en vivo.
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

  // Participación en vivo
  useEffect(() => {
    if (!slug || !election) return;
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource(`/api/public/elections/${encodeURIComponent(slug)}/stream`);
    es.onmessage = (ev) => {
      try {
        const snap = JSON.parse(ev.data) as LiveSnapshot;
        setOffsetMs(Date.parse(snap.serverTime) - Date.now());
        setElection((prev) =>
          prev
            ? { ...prev, usedCodes: snap.usedCodes, totalCodes: snap.totalCodes, closedAt: snap.closedAt, status: snap.status }
            : prev,
        );
      } catch {
        /* ignorar mensajes mal formados */
      }
    };
    return () => es.close();
    // Se reabre solo si cambia la votación, no en cada actualización.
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
