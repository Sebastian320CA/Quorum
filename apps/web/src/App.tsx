import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { PublicLayout } from './components/Layout';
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

function NotFound() {
  return (
    <PublicLayout>
      <div className="glass card center-card">
        <p className="eyebrow">Error 404</p>
        <h1>Señal perdida</h1>
        <p className="muted">Esta página no existe o fue movida.</p>
        <Link className="btn btn-primary" to="/">
          Volver al inicio
        </Link>
      </div>
    </PublicLayout>
  );
}

const Loading = () => (
  <div className="boot-screen" aria-busy="true">
    <div className="spinner" /> Cargando…
  </div>
);

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/e/:slug" element={<ElectionPage />} />
        <Route path="/e/:slug/votar" element={<BallotPage />} />

        <Route path="/admin/login" element={<AuthPage mode="login" />} />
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
