import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { LogIn, ShieldCheck, Wrench } from 'lucide-react';
import { useApp } from '../context';
import { isDemo } from '../data';
import { Button, Field, TextInput } from '../components/ui';
import { DemoBanner } from '../components/Layout';

export default function Login() {
  const { profile, signIn } = useApp();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  if (profile) return <Navigate to={profile.role === 'cliente' ? '/cliente' : '/'} replace />;

  const go = async (e?: string) => {
    setLoading(true);
    setError(null);
    try {
      await signIn(e ?? email, password);
      nav('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <DemoBanner />
      <div className="grid flex-1 lg:grid-cols-[1fr_1.1fr]">
        <div className="flex flex-col justify-center px-6 py-12 sm:px-12">
          <div className="mx-auto w-full max-w-sm">
            <img src="/logo.svg" alt="Equilíbrio Preditiva" className="mb-10 h-11 w-auto" />
            <h1 className="text-2xl font-bold tracking-tight text-ink-900">EQ Balance</h1>
            <p className="mt-1 text-sm text-ink-500">Relatórios técnicos de balanceamento industrial.</p>

            {isDemo ? (
              <div className="mt-8 space-y-3">
                <Button size="lg" className="w-full" icon={<ShieldCheck className="h-5 w-5" />} loading={loading} onClick={() => go('admin@demo')}>
                  Entrar como Administrador
                </Button>
                <Button size="lg" variant="secondary" className="w-full" icon={<Wrench className="h-5 w-5" />} onClick={() => go('operador@demo')}>
                  Entrar como Operador
                </Button>
                <p className="pt-2 text-xs leading-relaxed text-ink-400">
                  Modo demonstrativo: não há senha. Os dados ficam salvos somente neste navegador.
                </p>
              </div>
            ) : (
              <form className="mt-8 space-y-4" onSubmit={(e) => { e.preventDefault(); go(); }}>
                <Field label="E-mail">
                  <TextInput type="email" autoComplete="email" required value={email} onChange={setEmail} />
                </Field>
                <Field label="Senha">
                  <TextInput type="password" autoComplete="current-password" required value={password} onChange={setPassword} />
                </Field>
                {error && <p className="rounded-lg bg-bad-50 px-3 py-2 text-sm text-bad-700">{error}</p>}
                <Button size="lg" type="submit" className="w-full" loading={loading} icon={<LogIn className="h-5 w-5" />}>Entrar</Button>
              </form>
            )}
          </div>
        </div>
        <div className="relative hidden overflow-hidden bg-ink-800 lg:block">
          <svg className="absolute inset-0 h-full w-full opacity-[0.07]" aria-hidden>
            <defs>
              <pattern id="g" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="#fff" strokeWidth="1" /></pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#g)" />
          </svg>
          <div className="relative flex h-full flex-col justify-end p-14 text-white">
            <img src="/symbol.svg" alt="" className="mb-8 h-16 w-auto self-start" />
            <p className="max-w-md text-3xl font-semibold leading-tight tracking-tight">
              Do ensaio na balanceadora ao relatório assinado, sem planilha.
            </p>
            <div className="mt-10 grid max-w-md grid-cols-3 gap-6 border-t border-white/10 pt-6">
              {[['ISO 1940', 'Grau de qualidade'], ['2 planos', 'P1 · P2'], ['A4', 'PDF pronto']].map(([a, b]) => (
                <div key={a}><p className="num text-lg font-semibold text-brand-400">{a}</p><p className="text-xs text-white/50">{b}</p></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
