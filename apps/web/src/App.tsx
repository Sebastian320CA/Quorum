import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { PublicLayout } from './components/Layout';
import { useI18n } from './i18n';
import { RequireAuth } from './lib/auth';
import Landing from './pages/Landing';

// Las páginas pesadas se cargan bajo demanda: la landing llega rápido en celulares.
const ElectionPage = lazy(() => import('./pages/ElectionPage'));
const BallotPage = lazy(() => import('./pages/BallotPage'));
const AuthPage = lazy(() => import('./pages/AuthPage'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const NewElection = lazy(() => import('./pages/NewElection'));
const EditElection = lazy(() => import('./pages/EditElection'));
const ManageElection = lazy(() => import('./pages/ManageElection'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Legal = lazy(() => import('./pages/Legal'));

function NotFound() {
  const { t } = useI18n();
  return (
    <PublicLayout>
      <div className="glass card center-card">
        <p className="eyebrow">{t('nf.code')}</p>
        <h1>{t('nf.title')}</h1>
        <p className="muted">{t('nf.text')}</p>
        <Link className="btn btn-primary" to="/">
          {t('nf.back')}
        </Link>
      </div>
    </PublicLayout>
  );
}

function Loading() {
  const { t } = useI18n();
  return (
    <div className="boot-screen" aria-busy="true">
      <div className="spinner" /> {t('app.loading')}
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/e/:slug" element={<ElectionPage />} />
        <Route path="/e/:slug/votar" element={<BallotPage />} />

        <Route path="/privacy" element={<Legal kind="privacy" />} />
        <Route path="/terms" element={<Legal kind="terms" />} />
        <Route path="/admin/login" element={<AuthPage mode="login" />} />
        <Route path="/admin/olvide" element={<ForgotPassword />} />
        <Route path="/admin/restablecer" element={<ResetPassword />} />
        <Route path="/admin/registro" element={<AuthPage mode="register" />} />
        <Route
          path="/admin"
          element={
            <RequireAuth>
              <Dashboard />
            </RequireAuth>
          }
        />
        <Route
          path="/admin/nueva"
          element={
            <RequireAuth>
              <NewElection />
            </RequireAuth>
          }
        />
        <Route
          path="/admin/votaciones/:id"
          element={
            <RequireAuth>
              <ManageElection />
            </RequireAuth>
          }
        />
        <Route
          path="/admin/votaciones/:id/editar"
          element={
            <RequireAuth>
              <EditElection />
            </RequireAuth>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
