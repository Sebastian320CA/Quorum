import { Link, useNavigate } from 'react-router-dom';
import { CodeEntry } from '../components/CodeEntry';
import { PublicLayout } from '../components/Layout';
import { useI18n } from '../i18n';
import { useDocumentTitle } from '../lib/hooks';
import { saveVoterCode } from '../lib/session-code';

const STEPS = ['s1', 's2', 's3'] as const;
const FEATURES = ['f1', 'f2', 'f3', 'f4'] as const;

export default function Landing() {
  const { t } = useI18n();
  useDocumentTitle(t('landing.docTitle'));
  const navigate = useNavigate();

  return (
    <PublicLayout>
      <section className="hero">
        <p className="eyebrow">{t('landing.eyebrow')}</p>
        <h1>
          {t('landing.title1')}
          <span className="grad">{t('landing.title2')}</span>
        </h1>
        <p className="lead">{t('landing.lead')}</p>
        <div className="hero-actions">
          <Link className="btn btn-primary btn-lg" to="/admin/registro">
            {t('landing.ctaOrganize')}
          </Link>
          <a className="btn btn-ghost btn-lg" href="#votar">
            {t('landing.ctaCode')}
          </a>
        </div>
      </section>

      <section id="votar" className="glass code-card" aria-labelledby="votar-title">
        <h2 id="votar-title">{t('landing.voteTitle')}</h2>
        <p className="muted">{t('landing.voteHint')}</p>
        <CodeEntry
          buttonLabel={t('landing.enter')}
          onResolved={(code, result) => {
            saveVoterCode(result.slug, code);
            navigate(result.status === 'open' ? `/e/${result.slug}/votar` : `/e/${result.slug}`);
          }}
        />
      </section>

      <section className="section" aria-labelledby="como-title">
        <h2 id="como-title" className="section-title">
          {t('landing.how')}
        </h2>
        <div className="grid-3">
          {STEPS.map((s, i) => (
            <article className="glass card step" key={s}>
              <span className="step-n">{String(i + 1).padStart(2, '0')}</span>
              <h3>{t(`landing.${s}.title`)}</h3>
              <p>{t(`landing.${s}.text`)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="conf-title">
        <h2 id="conf-title" className="section-title">
          {t('landing.trust')}
        </h2>
        <div className="grid-2">
          {FEATURES.map((f) => (
            <article className="glass card feature" key={f}>
              <h3>{t(`landing.${f}.title`)}</h3>
              <p>{t(`landing.${f}.text`)}</p>
            </article>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}
