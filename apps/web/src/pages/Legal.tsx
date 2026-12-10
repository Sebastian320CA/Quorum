import { Link } from 'react-router-dom';
import { PublicLayout } from '../components/Layout';
import { Rich, useI18n, type MessageKey } from '../i18n';
import { useDocumentTitle, usePublicConfig } from '../lib/hooks';

// Fecha de la última revisión del texto legal.
const UPDATED = '2026-12-10T12:00:00Z';

const SECTIONS = {
  privacy: ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10'],
  terms: ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9'],
} as const;

export default function Legal({ kind }: { kind: 'privacy' | 'terms' }) {
  const { t, fmt } = useI18n();
  const config = usePublicConfig();
  useDocumentTitle(t(`${kind}.docTitle` as MessageKey));

  return (
    <PublicLayout>
      <article className="legal">
        <header className="election-head">
          <p className="eyebrow">Quorum</p>
          <h1>{t(`${kind}.title` as MessageKey)}</h1>
          <p className="muted small">{t('legal.updated', { date: fmt.date(UPDATED) })}</p>
          <p className="lead">{t(`${kind}.intro` as MessageKey)}</p>
        </header>

        <div className="glass card legal-body">
          {SECTIONS[kind].map((s, i) => (
            <section key={s}>
              <h2>
                {i + 1}. {t(`${kind}.${s}.h` as MessageKey)}
              </h2>
              <p>
                <Rich k={`${kind}.${s}.p` as MessageKey} />
              </p>
            </section>
          ))}

          <section>
            <h2>{t('legal.contact')}</h2>
            {config?.operatorName && (
              <p>
                {t('legal.operator')}: <strong>{config.operatorName}</strong>
              </p>
            )}
            <p>
              {config?.contactEmail ? (
                <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>
              ) : (
                <span className="muted">{t('legal.noContact')}</span>
              )}
            </p>
          </section>
        </div>

        <p className="center-text">
          <Link to="/">{t('legal.back')}</Link>
        </p>
      </article>
    </PublicLayout>
  );
}
