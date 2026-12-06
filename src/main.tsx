import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import './index.css';
import { AppProvider, useApp } from './context';
import { FeedbackProvider, Spinner } from './components/ui';
import { Layout } from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Reports from './pages/Reports';
import Clients from './pages/Clients';
import ClientDetail from './pages/ClientDetail';
import Equipments from './pages/Equipments';

const ReportWizard = lazy(() => import('./report/ReportWizard'));
const ReportView = lazy(() => import('./pages/ReportView'));
const Settings = lazy(() => import('./pages/Settings'));
const VisionPage = lazy(() => import('./vision/VisionPage'));
const VisionAdmin = lazy(() => import('./vision/VisionAdmin'));
const ImportClients = lazy(() => import('./clients/ImportClients'));
const Approvals = lazy(() => import('./pages/Approvals'));
import NewReport from './pages/NewReport';
const PortalHome = lazy(() => import('./portal/PortalPages').then((m) => ({ default: m.PortalHome })));
const PortalLogin = lazy(() => import('./portal/PortalPages').then((m) => ({ default: m.PortalLogin })));
const PortalAccess = lazy(() => import('./portal/PortalPages').then((m) => ({ default: m.PortalAccess })));

function Blocked() {
  const { profile, signOut } = useApp();
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50 p-6">
      <div className="max-w-md rounded-2xl bg-white p-8 shadow-card ring-1 ring-ink-100">
        <h1 className="text-xl font-bold text-ink-900">Acesso aguardando liberação</h1>
        <p className="mt-2 text-sm text-ink-600">Olá, {profile?.nome}. Seu usuário ({profile?.email}) foi criado, mas ainda precisa ser liberado por um administrador em <b>Configurações → Usuários</b>.</p>
        <button type="button" className="mt-6 text-sm font-semibold text-brand-600 hover:underline" onClick={() => void signOut()}>Sair</button>
      </div>
    </div>
  );
}

function Protected({ children }: { children: React.ReactNode }) {
  const { profile, ready } = useApp();
  if (!ready) return <Spinner />;
  if (!profile) return <Navigate to="/login" replace />;
  // usuários de clientes só usam a área do cliente
  if (profile.role === 'cliente') return <Navigate to="/cliente" replace />;
  if (!profile.ativo) return <Blocked />;
  return <>{children}</>;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AppProvider>
        <FeedbackProvider>
          <Suspense fallback={<Spinner />}>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/cliente" element={<PortalHome />} />
              <Route path="/cliente/entrar" element={<PortalLogin />} />
              <Route path="/cliente/acesso" element={<PortalAccess />} />
              <Route element={<Protected><Layout /></Protected>}>
                <Route index element={<Dashboard />} />
                <Route path="relatorios" element={<Reports />} />
                <Route path="aprovacoes" element={<Approvals />} />
                <Route path="relatorios/novo" element={<NewReport />} />
                <Route path="relatorios/novo/manual" element={<ReportWizard />} />
                <Route path="relatorios/novo/ia" element={<VisionPage />} />
                <Route path="relatorios/:id/ia" element={<VisionPage />} />
                <Route path="eq-vision" element={<VisionAdmin />} />
                <Route path="relatorios/:id" element={<ReportView />} />
                <Route path="relatorios/:id/editar" element={<ReportWizard />} />
                <Route path="clientes" element={<Clients />} />
                <Route path="clientes/importar" element={<ImportClients />} />
                <Route path="clientes/:id" element={<ClientDetail />} />
                <Route path="equipamentos" element={<Equipments />} />
                <Route path="configuracoes" element={<Settings />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </Suspense>
        </FeedbackProvider>
      </AppProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
