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
import NewReport from './pages/NewReport';

function Protected({ children }: { children: React.ReactNode }) {
  const { profile, ready } = useApp();
  if (!ready) return <Spinner />;
  if (!profile) return <Navigate to="/login" replace />;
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
              <Route element={<Protected><Layout /></Protected>}>
                <Route index element={<Dashboard />} />
                <Route path="relatorios" element={<Reports />} />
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
