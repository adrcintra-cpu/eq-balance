import { useEffect, useState } from 'react';
import { ImageUp, Lock, Save, ShieldCheck, Upload, Users, Wrench } from 'lucide-react';
import { api, isDemo } from '../data';
import { useApp } from '../context';
import type { CompanySettings, Profile, Role } from '../types';
import { Button, Card, Field, NumberInput, PageHeader, Select, Spinner, TextArea, TextInput, useFeedback } from '../components/ui';
import { formatReportNumber, fmtNum, maskCNPJ, maskPhone, parseNum } from '../lib/format';
import { ISO_GRADES } from '../data/defaults';

export default function Settings() {
  const { isAdmin, refreshSettings, profile } = useApp();
  const { toast } = useFeedback();
  const [s, setS] = useState<CompanySettings | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [timbUrl, setTimbUrl] = useState<string | null>(null);
  const [gradesText, setGradesText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.getSettings().then(async (x) => {
      setS(x);
      setGradesText(x.graus_qualidade.map((g) => fmtNum(g, 2)).join('; '));
      setLogoUrl((await api.brandingUrl(x.logo)) ?? '/logo.svg');
      setTimbUrl(await api.brandingUrl(x.timbrado));
    });
    api.listProfiles().then(setProfiles).catch(() => {});
  }, []);

  if (!s) return <Spinner />;
  const set = <K extends keyof CompanySettings>(k: K) => (v: CompanySettings[K]) => setS({ ...s, [k]: v });
  const ro = !isAdmin;

  const upload = async (kind: 'logo' | 'timbrado', f?: File) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return toast('error', 'Arquivo acima de 5 MB.');
    try {
      const ref = await api.uploadBranding(kind, f);
      setS({ ...s, [kind]: ref });
      const u = await api.brandingUrl(ref);
      if (kind === 'logo') setLogoUrl(u); else setTimbUrl(u);
      toast('info', 'Imagem carregada. Salve para aplicar.');
    } catch (e) { toast('error', (e as Error).message); }
  };

  const save = async () => {
    const grades = gradesText.split(/[;\s]+/).map((t) => parseNum(t)).filter((x): x is number => x != null && x > 0);
    if (!grades.length) return toast('error', 'Informe ao menos um grau de qualidade.');
    setSaving(true);
    try {
      const saved = await api.saveSettings({ ...s, graus_qualidade: [...new Set(grades)].sort((a, b) => a - b) });
      setS(saved);
      await refreshSettings();
      toast('ok', 'Configurações salvas.');
    } catch (e) { toast('error', (e as Error).message); } finally { setSaving(false); }
  };

  const changeRole = async (p: Profile, role: Role) => {
    if (p.id === profile?.id) return toast('error', 'Você não pode alterar o próprio perfil.');
    await api.setRole(p.id, role);
    setProfiles((l) => l.map((x) => (x.id === p.id ? { ...x, role } : x)));
    toast('ok', 'Permissão atualizada.');
  };
  const changeActive = async (p: Profile, ativo: boolean) => {
    if (p.id === profile?.id) return toast('error', 'Você não pode bloquear o próprio usuário.');
    try {
      await api.setActive(p.id, ativo);
      setProfiles((l) => l.map((x) => (x.id === p.id ? { ...x, ativo } : x)));
      toast('ok', ativo ? 'Acesso liberado.' : 'Usuário bloqueado.');
    } catch (e) { toast('error', (e as Error).message); }
  };
  const staff = profiles.filter((p) => p.role !== 'cliente');

  return (
    <>
      <PageHeader title="Configurações" subtitle={isAdmin ? 'Identidade, numeração, parâmetros técnicos e usuários.' : 'Somente administradores podem alterar as configurações.'}
        actions={isAdmin && <Button loading={saving} icon={<Save className="h-4 w-4" />} onClick={save}>Salvar configurações</Button>} />
      {ro && <p className="mb-4 flex items-center gap-2 rounded-lg bg-ink-100 px-4 py-2.5 text-sm text-ink-600"><Lock className="h-4 w-4" />Modo leitura (perfil Operador).</p>}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Identidade visual">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <p className="label">Logotipo</p>
              <div className="flex h-28 items-center justify-center rounded-lg border border-ink-100 bg-ink-50 p-3">{logoUrl && <img src={logoUrl} alt="Logo" className="max-h-full max-w-full object-contain" />}</div>
              {!ro && <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-brand-700"><ImageUp className="h-4 w-4" />Substituir logotipo
                <input type="file" accept="image/png,image/jpeg,image/svg+xml" className="hidden" onChange={(e) => upload('logo', e.target.files?.[0])} /></label>}
              <p className="mt-1 text-xs text-ink-400">Aplicado sem alterar proporções. SVG ou PNG transparente.</p>
            </div>
            <div>
              <p className="label">Timbrado (fundo A4)</p>
              <div className="flex h-28 items-center justify-center rounded-lg border border-ink-100 bg-ink-50 p-2">
                {timbUrl ? <img src={timbUrl} alt="Timbrado" className="max-h-full object-contain" /> : <span className="text-xs text-ink-400">Nenhum timbrado</span>}
              </div>
              {!ro && <div className="mt-2 flex gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-brand-700"><Upload className="h-4 w-4" />Importar
                  <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => upload('timbrado', e.target.files?.[0])} /></label>
                {s.timbrado && <button className="text-sm text-ink-500 hover:text-bad-700" onClick={() => { setS({ ...s, timbrado: null }); setTimbUrl(null); }}>Remover</button>}
              </div>}
              <p className="mt-1 text-xs text-ink-400">Imagem A4 retrato (1240×1754 px ou maior). Deixe o topo e o rodapé livres para o cabeçalho.</p>
            </div>
          </div>
        </Card>

        <Card title="Dados institucionais (cabeçalho e rodapé)">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome fantasia"><TextInput disabled={ro} value={s.nome_fantasia} onChange={set('nome_fantasia')} /></Field>
            <Field label="Razão social"><TextInput disabled={ro} value={s.razao_social} onChange={set('razao_social')} /></Field>
            <Field label="CNPJ"><TextInput disabled={ro} value={s.cnpj} onChange={(v) => set('cnpj')(maskCNPJ(v))} /></Field>
            <Field label="Site"><TextInput disabled={ro} value={s.site} onChange={set('site')} /></Field>
            <Field label="Endereço" className="sm:col-span-2"><TextInput disabled={ro} value={s.endereco} onChange={set('endereco')} /></Field>
            <Field label="Telefone"><TextInput disabled={ro} value={s.telefone} onChange={(v) => set('telefone')(maskPhone(v))} /></Field>
            <Field label="WhatsApp"><TextInput disabled={ro} value={s.whatsapp} onChange={(v) => set('whatsapp')(maskPhone(v))} /></Field>
            <Field label="E-mail"><TextInput disabled={ro} value={s.email} onChange={set('email')} /></Field>
            <Field label="Texto adicional do rodapé"><TextInput disabled={ro} value={s.texto_rodape} onChange={set('texto_rodape')} /></Field>
          </div>
        </Card>

        <Card title="Numeração dos relatórios">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Prefixo"><TextInput disabled={ro} value={s.numero_prefixo} onChange={(v) => set('numero_prefixo')(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} /></Field>
            <Field label="Próximo número"><TextInput disabled={ro} inputMode="numeric" value={String(s.numero_proximo)} onChange={(v) => set('numero_proximo')(Math.max(1, Number(v.replace(/\D/g, '')) || 1))} /></Field>
            <Field label="Dígitos"><TextInput disabled={ro} inputMode="numeric" value={String(s.numero_digitos)} onChange={(v) => set('numero_digitos')(Math.min(8, Math.max(1, Number(v.replace(/\D/g, '')) || 4)))} /></Field>
          </div>
          <p className="mt-3 text-sm text-ink-500">Próximo: <span className="num font-semibold text-ink-900">{formatReportNumber(s.numero_prefixo, s.numero_proximo, s.numero_digitos)}</span></p>
        </Card>

        <Card title={<span className="flex items-center gap-2"><Wrench className="h-4 w-4 text-brand-500" />Parâmetros técnicos homologados</span>}>
          <div className="grid gap-4">
            <Field label="Graus de qualidade disponíveis (separados por ;)" hint={`Padrão ISO 1940: ${ISO_GRADES.map((g) => fmtNum(g)).join('; ')}`}>
              <TextInput disabled={ro} value={gradesText} onChange={setGradesText} />
            </Field>
            <Field label="Constante π no cálculo de ω" hint="A planilha original usa 3,14. Altere somente após validação da Equilíbrio Preditiva.">
              <Select disabled={ro} value={s.pi_modo} onChange={(v) => set('pi_modo')(v)} options={[{ value: 'planilha', label: 'π = 3,14 (igual à planilha original)' }, { value: 'exato', label: 'π exato (3,14159…)' }]} />
            </Field>
            <Field label="Distribuição da tolerância em dois planos" hint="Plano único (estático) sempre usa a tolerância total no raio P1.">
              <Select disabled={ro} value={s.regra_tolerancia} onChange={(v) => set('regra_tolerancia')(v)} options={[
                { value: 'igual', label: '50% / 50% entre P1 e P2' },
                { value: 'percentual', label: 'Percentual personalizado por plano' },
                { value: 'manual', label: 'Sem distribuição automática' },
              ]} />
            </Field>
            {s.regra_tolerancia === 'percentual' && (
              <div className="grid grid-cols-2 gap-4">
                <Field label="Parcela de U no P1"><NumberInput unit="%" min={0} max={100} decimals={1} value={s.tol_p1_pct} onChange={(v) => !ro && set('tol_p1_pct')(v ?? 50)} disabled={ro} /></Field>
                <Field label="Parcela de U no P2"><input className="input num text-right" disabled value={`${fmtNum(100 - s.tol_p1_pct, 1)} %`} /></Field>
              </div>
            )}
            <label className={`flex items-start gap-3 rounded-lg border p-3 ${s.regra_homologada ? 'border-ok-500/40 bg-ok-50' : 'border-amber-300 bg-amber-50'}`}>
              <input type="checkbox" className="mt-1 h-5 w-5 accent-brand-500" disabled={ro} checked={s.regra_homologada} onChange={(e) => set('regra_homologada')(e.target.checked)} />
              <span className="text-sm">
                <b>Regra homologada pela Equilíbrio Preditiva</b>
                <span className="block text-xs text-ink-500">Enquanto desmarcado, a distribuição em dois planos aparece como <b>hipótese de teste pendente de homologação</b> na tela e no PDF. Relatórios já salvos mantêm a regra vigente na época.</span>
              </span>
            </label>
          </div>
        </Card>

        <Card title="Textos padrão dos relatórios" className="xl:col-span-2">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Norma técnica"><TextInput disabled={ro} value={s.norma_padrao} onChange={set('norma_padrao')} /></Field>
            <Field label="Observações padrão" className="md:col-span-2"><TextArea disabled={ro} rows={3} value={s.observacoes_padrao} onChange={set('observacoes_padrao')} /></Field>
            <Field label="Recomendações padrão" className="md:col-span-3"><TextArea disabled={ro} rows={2} value={s.recomendacoes_padrao} onChange={set('recomendacoes_padrao')} /></Field>
          </div>
        </Card>

        <Card title={<span className="flex items-center gap-2"><Users className="h-4 w-4 text-brand-500" />Usuários e permissões</span>} className="xl:col-span-2">
          <ul className="divide-y divide-ink-100">
            {staff.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink-900">{p.nome}{!p.ativo && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">Aguardando liberação / bloqueado</span>}</p>
                  <p className="text-xs text-ink-500">{p.email}</p>
                </div>
                {isAdmin ? (
                  <>
                    <Select className="w-44" value={p.role} onChange={(v) => changeRole(p, v)} options={[{ value: 'admin', label: 'Administrador' }, { value: 'operator', label: 'Operador' }]} />
                    {p.id !== profile?.id && (
                      <Button size="sm" variant={p.ativo ? 'secondary' : 'primary'} onClick={() => changeActive(p, !p.ativo)}>{p.ativo ? 'Bloquear' : 'Liberar acesso'}</Button>
                    )}
                  </>
                ) : <span className="text-sm text-ink-500">{p.role === 'admin' ? 'Administrador' : 'Operador'}</span>}
              </li>
            ))}
          </ul>
          <div className="mt-4 rounded-lg bg-ink-50 p-4 text-sm text-ink-600">
            <p className="flex items-center gap-2 font-semibold text-ink-800"><ShieldCheck className="h-4 w-4" />Perfis</p>
            <p className="mt-1"><b>Administrador:</b> configurações, usuários, aprovação/reprovação, exclusões. <b>Operador:</b> cria e edita relatórios, clientes e equipamentos e envia para conferência.</p>
            <p className="mt-1">{isDemo ? 'No modo demonstrativo, troque de perfil saindo e entrando novamente.' : 'Novos usuários da equipe: crie pelo painel do Supabase (Authentication → Users → Add user). Eles entram como Operador e só acessam depois que você clicar em "Liberar acesso" aqui. Contatos de clientes são convidados na ficha de cada cliente (Área do cliente) e não aparecem nesta lista.'}</p>
          </div>
        </Card>
      </div>
    </>
  );
}
