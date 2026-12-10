import type { ElectionStatus } from '@quorum/shared';
import { useI18n } from '../i18n';

export function StatusBadge({ status }: { status: ElectionStatus }) {
  const { t } = useI18n();
  return (
    <span className={`badge badge-${status}`}>
      <i className="badge-dot" aria-hidden="true" />
      {t(`status.${status}`)}
    </span>
  );
}
