import type { ElectionStatus } from '@quorum/shared';

const LABELS: Record<ElectionStatus, string> = {
  scheduled: 'Programada',
  open: 'Urnas abiertas',
  closed: 'Cerrada',
};

export function StatusBadge({ status }: { status: ElectionStatus }) {
  return (
    <span className={`badge badge-${status}`}>
      <i className="badge-dot" aria-hidden="true" />
      {LABELS[status]}
    </span>
  );
}
