import type {
  AdminElectionDetail,
  AdminElectionSummary,
  BallotChoice,
  CreateElectionInput,
  ElectionInput,
  ElectionResults,
  InviteResult,
  LiveSnapshot,
  OrganizerDTO,
  PublicConfig,
  PublicElection,
} from '@quorum/shared';
import { getLang } from '../i18n/lang';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        'X-Lang': getLang(),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      getLang() === 'es'
        ? 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.'
        : 'Cannot reach the server. Check your connection and try again.',
      'network',
    );
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, data?.error ?? (getLang() === 'es' ? 'Ocurrió un error inesperado' : 'An unexpected error occurred'), data?.code);
  }
  return data as T;
}

const get = <T>(p: string) => request<T>('GET', p);
const post = <T>(p: string, b?: unknown) => request<T>('POST', p, b ?? {});

export interface LookupResult {
  slug: string;
  title: string;
  status: 'scheduled' | 'open' | 'closed';
}

export const api = {
  // Cuenta del organizador
  me: () => get<OrganizerDTO>('/api/auth/me'),
  login: (email: string, password: string) => post<OrganizerDTO>('/api/auth/login', { email, password }),
  register: (orgName: string, email: string, password: string, acceptTerms: boolean) =>
    post<OrganizerDTO>('/api/auth/register', { orgName, email, password, acceptTerms }),
  forgotPassword: (email: string) => post<{ ok: true }>('/api/auth/forgot', { email }),
  resetPassword: (token: string, password: string) => post<{ ok: true }>('/api/auth/reset', { token, password }),
  logout: () => post<void>('/api/auth/logout'),

  // Panel del organizador
  listElections: () => get<AdminElectionSummary[]>('/api/admin/elections'),
  createElection: (input: CreateElectionInput) =>
    post<{ id: string; slug: string; codes: string[] }>('/api/admin/elections', input),
  getElection: (id: string) => get<AdminElectionDetail>(`/api/admin/elections/${id}`),
  updateElection: (id: string, input: ElectionInput) => request<{ ok: true }>('PUT', `/api/admin/elections/${id}`, input),
  addCodes: (id: string, count: number) => post<{ codes: string[] }>(`/api/admin/elections/${id}/codes`, { count }),
  inviteByEmail: (id: string, emails: string[], lang: string) =>
    post<InviteResult>(`/api/admin/elections/${id}/invite`, {
      emails,
      lang,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  closeElection: (id: string) => post<{ ok: true }>(`/api/admin/elections/${id}/close`),
  deleteElection: (id: string) => request<void>('DELETE', `/api/admin/elections/${id}`),

  // Público
  config: () => get<PublicConfig>('/api/public/config'),
  reportUrl: (slug: string, lang: string) =>
    `/api/public/elections/${encodeURIComponent(slug)}/report.pdf?lang=${lang}&tz=${encodeURIComponent(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    )}`,
  live: (slug: string) => get<LiveSnapshot>(`/api/public/elections/${encodeURIComponent(slug)}/live`),
  publicElection: (slug: string) => get<PublicElection>(`/api/public/elections/${encodeURIComponent(slug)}`),
  results: (slug: string) =>
    get<{ election: PublicElection; results: ElectionResults }>(
      `/api/public/elections/${encodeURIComponent(slug)}/results`,
    ),
  verifyReceipt: (slug: string, receipt: string) =>
    post<{ included: boolean }>(`/api/public/elections/${encodeURIComponent(slug)}/verify-receipt`, { receipt }),
  lookupCode: (code: string) => post<LookupResult>('/api/public/vote/lookup', { code }),
  vote: (code: string, choices: BallotChoice[]) => post<{ receipt: string }>('/api/public/vote', { code, choices }),
};
