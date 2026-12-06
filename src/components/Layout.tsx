import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BadgeCheck, Building2, ScanLine, ChevronsLeft, ChevronsRight, FileText, FlaskConical, LayoutDashboard, LogOut, Menu, Plus, Settings, Wrench, X,
} from 'lucide-react';
import { useApp } from '../context';
import { api, isDemo } from '../data';
import { cx } from './ui';

const NAV = [
  { to: '/', label: 'Visão geral', icon: LayoutDashboard, end: true },
  { to: '/relatorios/novo', label: 'Novo relatório', icon: Plus },
  { to: '/relatorios', label: 'Relatórios', icon: FileText, end: true },
  { to: '/aprovacoes', label: 'Aprovações', icon: BadgeCheck, admin: true },
  { to: '/clientes', label: 'Clientes', icon: Building2 },
  { to: '/equipamentos', label: 'Equipamentos', icon: Wrench },
  { to: '/eq-vision', label: 'Base EQ Vision', icon: ScanLine, admin: true },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
];

export function DemoBanner() {
  if (!isDemo) return null;
  return (
    <div className="flex items-center justify-center gap-2 bg-ink-900 px-3 py-1.5 text-center text-xs font-medium text-white">
      <FlaskConical className="h-3.5 w-3.5 text-brand-400" />
      MODO DEMONSTRATIVO — dados salvos apenas neste navegador. Configure o Supabase para uso em produção.
    </div>
  );
}

export function Layout() {
  const { profile, signOut, logoUrl, isAdmin } = useApp();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('eqb.sidebar') === '1');
  const [moreOpen, setMoreOpen] = useState(false);
  const nav = useNavigate();
  const loc = useLocation();
  // contador de relatórios aguardando aprovação (administrador)
  const [pendentes, setPendentes] = useState(0);
  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    api.listReports({ status: 'aguardando' }).then((l) => alive && setPendentes(l.length)).catch(() => {});
    return () => { alive = false; };
  }, [isAdmin, loc.pathname]);
  const toggle = () => {
    localStorage.setItem('eqb.sidebar', collapsed ? '0' : '1');
    setCollapsed(!collapsed);
  };
  const out = async () => {
    await signOut();
    nav('/login');
  };

  return (
    <div className="flex min-h-screen flex-col">
      <DemoBanner />
      <div className="flex flex-1">
        {/* Sidebar desktop */}
        <aside className={cx('sticky top-0 hidden h-screen shrink-0 flex-col border-r border-ink-100 bg-white transition-[width] duration-200 lg:flex', collapsed ? 'w-[76px]' : 'w-64')}>
          <div className={cx('flex h-16 items-center border-b border-ink-100', collapsed ? 'justify-center px-2' : 'px-5')}>
            {collapsed ? <img src="/symbol.svg" alt="Equilíbrio" className="h-8 w-auto" /> : <img src={logoUrl} alt="Equilíbrio Preditiva" className="h-8 w-auto max-w-[180px] object-contain" />}
          </div>
          <nav className="flex-1 space-y-1 p-3">
            {NAV.filter((n) => !('admin' in n) || isAdmin).map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} title={collapsed ? n.label : undefined}
                className={({ isActive }) => cx(
                  'group flex h-11 items-center gap-3 rounded-lg px-3 text-[14.5px] font-medium transition-colors',
                  collapsed && 'justify-center px-0',
                  n.to === '/relatorios/novo'
                    ? isActive ? 'bg-brand-600 text-white' : 'bg-brand-500 text-white hover:bg-brand-600'
                    : isActive ? 'bg-ink-800 text-white' : 'text-ink-600 hover:bg-ink-50 hover:text-ink-900',
                )}>
                <span className="relative">
                  <n.icon className="h-[19px] w-[19px] shrink-0" strokeWidth={1.8} />
                  {collapsed && n.to === '/aprovacoes' && pendentes > 0 && <span className="absolute -right-1.5 -top-1.5 h-2.5 w-2.5 rounded-full bg-brand-500 ring-2 ring-white" />}
                </span>
                {!collapsed && n.label}
                {!collapsed && n.to === '/aprovacoes' && pendentes > 0 && <span className="num ml-auto rounded-full bg-brand-500 px-2 py-0.5 text-xs font-semibold text-white">{pendentes}</span>}
              </NavLink>
            ))}
          </nav>
          <div className="border-t border-ink-100 p-3">
            {!collapsed && profile && (
              <div className="mb-2 px-3">
                <p className="truncate text-sm font-semibold text-ink-800">{profile.nome}</p>
                <p className="text-xs text-ink-400">{profile.role === 'admin' ? 'Administrador' : 'Operador'}</p>
              </div>
            )}
            <button onClick={out} title="Sair" className={cx('flex h-11 w-full items-center gap-3 rounded-lg px-3 text-[14.5px] font-medium text-ink-600 hover:bg-ink-50', collapsed && 'justify-center px-0')}>
              <LogOut className="h-[19px] w-[19px]" strokeWidth={1.8} /> {!collapsed && 'Sair'}
            </button>
            <button onClick={toggle} className={cx('mt-1 flex h-9 w-full items-center gap-3 rounded-lg px-3 text-xs text-ink-400 hover:bg-ink-50', collapsed && 'justify-center px-0')} aria-label="Recolher menu">
              {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" /> Recolher</>}
            </button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Topo celular */}
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-ink-100 bg-white/95 px-4 backdrop-blur lg:hidden">
            <img src={logoUrl} alt="Equilíbrio Preditiva" className="h-7 w-auto max-w-[150px] object-contain" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">EQ Balance</span>
          </header>
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-8">
            <Outlet />
          </main>
        </div>
      </div>

      {/* Navegação inferior celular — prioriza Novo relatório */}
      {!loc.pathname.startsWith('/relatorios/novo/') && !loc.pathname.endsWith('/editar') && !loc.pathname.endsWith('/ia') && (
        <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-100 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          <div className="grid grid-cols-5 items-end">
            <Tab to="/" end icon={LayoutDashboard} label="Início" />
            <Tab to="/relatorios" end icon={FileText} label="Relatórios" />
            <div className="flex justify-center">
              <NavLink to="/relatorios/novo" className="-mt-6 mb-1.5 flex h-16 w-16 flex-col items-center justify-center rounded-2xl bg-brand-500 text-white shadow-lg shadow-brand-500/30 active:bg-brand-600" aria-label="Novo relatório">
                <Plus className="h-7 w-7" strokeWidth={2.2} />
                <span className="text-[10px] font-semibold">Novo</span>
              </NavLink>
            </div>
            <Tab to="/clientes" icon={Building2} label="Clientes" />
            <button onClick={() => setMoreOpen(true)} className="flex h-16 flex-col items-center justify-center gap-1 text-ink-500">
              <Menu className="h-5 w-5" /> <span className="text-[11px] font-medium">Mais</span>
            </button>
          </div>
        </nav>
      )}
      {moreOpen && (
        <div className="fixed inset-0 z-50 bg-ink-950/40 lg:hidden" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold text-ink-500">{profile?.nome}</span>
              <button onClick={() => setMoreOpen(false)} className="p-2 text-ink-400"><X className="h-5 w-5" /></button>
            </div>
            {[...(isAdmin ? [{ to: '/aprovacoes', label: pendentes ? `Aprovações (${pendentes})` : 'Aprovações', icon: BadgeCheck }] : []), { to: '/equipamentos', label: 'Equipamentos', icon: Wrench }, ...(isAdmin ? [{ to: '/eq-vision', label: 'Base EQ Vision', icon: ScanLine }] : []), { to: '/configuracoes', label: 'Configurações', icon: Settings }].map((n) => (
              <button key={n.to} onClick={() => { setMoreOpen(false); nav(n.to); }} className="flex h-14 w-full items-center gap-3 rounded-lg px-3 text-base font-medium text-ink-800 hover:bg-ink-50">
                <n.icon className="h-5 w-5 text-ink-500" /> {n.label}
              </button>
            ))}
            <button onClick={out} className="flex h-14 w-full items-center gap-3 rounded-lg px-3 text-base font-medium text-bad-700 hover:bg-bad-50">
              <LogOut className="h-5 w-5" /> Sair
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Tab({ to, label, icon: Icon, end }: { to: string; label: string; icon: typeof Menu; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cx('flex h-16 flex-col items-center justify-center gap-1', isActive ? 'text-brand-600' : 'text-ink-500')}>
      <Icon className="h-5 w-5" strokeWidth={1.9} />
      <span className="text-[11px] font-medium">{label}</span>
    </NavLink>
  );
}
