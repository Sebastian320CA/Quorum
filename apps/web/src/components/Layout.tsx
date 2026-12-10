import type { ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { LanguageSwitch, useI18n } from '../i18n';
import { useAuth } from '../lib/auth';
import { useNow } from '../lib/hooks';
import { Logo } from './Logo';
import { Starfield } from './Starfield';

function UtcClock() {
  const { t } = useI18n();
  const now = useNow(0, 1000);
  const d = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <span className="telemetry" title={t('nav.utcTitle')} aria-hidden="true">
      <i className="dot" /> UTC {pad(d.getUTCHours())}:{pad(d.getUTCMinutes())}:{pad(d.getUTCSeconds())}
    </span>
  );
}

function Background() {
  return (
    <>
      <div className="aurora no-print" aria-hidden="true">
        <span className="orb orb-a" />
        <span className="orb orb-b" />
      </div>
      <Starfield />
    </>
  );
}

function Footer() {
  const { t } = useI18n();
  return (
    <footer className="footer no-print">
      <p>
        <strong>Quorum</strong> · {t('footer.tagline')}
      </p>
      <p className="footer-links">
        <Link to="/privacy">{t('footer.privacy')}</Link>
        <span aria-hidden="true">·</span>
        <Link to="/terms">{t('footer.terms')}</Link>
      </p>
    </footer>
  );
}

export function PublicLayout({ children }: { children: ReactNode }) {
  const { organizer } = useAuth();
  const { t } = useI18n();
  return (
    <div className="shell">
      <Background />
      <header className="nav no-print">
        <Logo />
        <div className="nav-right">
          <UtcClock />
          <LanguageSwitch />
          <Link className="btn btn-ghost btn-sm" to={organizer ? '/admin' : '/admin/login'}>
            {organizer ? t('nav.myPanel') : t('nav.organizers')}
          </Link>
        </div>
      </header>
      <main className="page">{children}</main>
      <Footer />
    </div>
  );
}

export function AdminLayout({ children }: { children: ReactNode }) {
  const { organizer, logout } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <div className="shell">
      <Background />
      <header className="nav no-print">
        <Logo to="/admin" />
        <nav className="nav-links" aria-label={t('nav.main')}>
          <NavLink to="/admin" end>
            {t('nav.elections')}
          </NavLink>
          <NavLink to="/admin/nueva">{t('nav.new')}</NavLink>
        </nav>
        <div className="nav-right">
          <LanguageSwitch />
          <span className="org-chip" title={organizer?.email}>
            {organizer?.orgName}
          </span>
          <button
            className="btn btn-ghost btn-sm"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
          >
            {t('nav.logout')}
          </button>
        </div>
      </header>
      <main className="page">{children}</main>
      <Footer />
    </div>
  );
}
