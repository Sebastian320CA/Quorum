import type { ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useNow } from '../lib/hooks';
import { Logo } from './Logo';
import { Starfield } from './Starfield';

function UtcClock() {
  const now = useNow(0, 1000);
  const d = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <span className="telemetry" title="Hora universal coordinada" aria-hidden="true">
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
  return (
    <footer className="footer no-print">
      <p>
        <strong>Quorum</strong> · Votaciones con códigos únicos. Voto secreto, resultados solo al cierre y
        auditoría verificable.
      </p>
    </footer>
  );
}

export function PublicLayout({ children }: { children: ReactNode }) {
  const { organizer } = useAuth();
  return (
    <div className="shell">
      <Background />
      <header className="nav no-print">
        <Logo />
        <div className="nav-right">
          <UtcClock />
          <Link className="btn btn-ghost btn-sm" to={organizer ? '/admin' : '/admin/login'}>
            {organizer ? 'Mi panel' : 'Organizadores'}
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
  const navigate = useNavigate();
  return (
    <div className="shell">
      <Background />
      <header className="nav no-print">
        <Logo to="/admin" />
        <nav className="nav-links" aria-label="Principal">
          <NavLink to="/admin" end>
            Votaciones
          </NavLink>
          <NavLink to="/admin/nueva">Nueva</NavLink>
        </nav>
        <div className="nav-right">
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
            Salir
          </button>
        </div>
      </header>
      <main className="page">{children}</main>
      <Footer />
    </div>
  );
}
