-- EQ Vision: identificação de componentes por IA, base de conhecimento e consumo.

-- Novos campos de identificação no relatório
alter table public.reports
  add column if not exists fabricante text not null default '',
  add column if not exists modelo text not null default '',
  add column if not exists numero_serie text not null default '',
  add column if not exists descricao_componente text not null default '',
  add column if not exists identificacao_ia jsonb;

-- Base de conhecimento
create table public.vision_components (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  aliases text[] not null default '{}',
  categoria text not null default 'Outro componente rotativo',
  descricao text not null default '',
  caracteristicas text not null default '',
  balanceamento_usual text not null default '',
  fotos text[] not null default '{}' check (cardinality(fotos) <= 6),
  ativo boolean not null default true,
  created_by uuid references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger vision_components_touch before insert or update on public.vision_components for each row execute function public.touch();

-- Identificações confirmadas/corrigidas (referências para futuras análises)
create table public.vision_feedback (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.reports(id) on delete set null,
  sugerido_nome text,
  sugerido_categoria text,
  confianca text not null default 'baixa',
  nome_confirmado text not null default '',
  categoria text not null default '',
  tipo_rotor text not null default '',
  observacao text not null default '',
  corrigido boolean not null default false,
  validado boolean not null default false,
  component_id uuid references public.vision_components(id) on delete set null,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.vision_feedback(validado, created_at desc);

-- Operador não valida a própria identificação
create or replace function public.guard_feedback_validation() returns trigger language plpgsql as $$
begin
  if new.validado and not public.is_admin() then
    raise exception 'Somente administradores validam identificações.';
  end if;
  return new;
end $$;
create trigger vision_feedback_guard before insert or update on public.vision_feedback
  for each row execute function public.guard_feedback_validation();

-- Consumo da IA (gravado apenas pelo servidor com service role)
create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  provider text not null,
  model text not null,
  images int not null default 0,
  input_tokens int,
  output_tokens int,
  latency_ms int not null default 0,
  status text not null check (status in ('ok','erro')),
  error text,
  created_at timestamptz not null default now()
);
create index on public.ai_usage(user_id, created_at desc);

alter table public.vision_components enable row level security;
alter table public.vision_feedback enable row level security;
alter table public.ai_usage enable row level security;

create policy "vision kb: leitura" on public.vision_components for select to authenticated using (public.is_active());
create policy "vision kb: admin grava" on public.vision_components for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "vision fb: leitura admin" on public.vision_feedback for select to authenticated using (public.is_admin());
create policy "vision fb: inserir" on public.vision_feedback for insert to authenticated with check (public.is_active() and created_by = auth.uid());
create policy "vision fb: admin corrige" on public.vision_feedback for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "ai usage: leitura admin" on public.ai_usage for select to authenticated using (public.is_admin());
-- sem políticas de escrita: somente o service role (servidor) insere

-- Storage privado das fotos de referência
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vision-kb', 'vision-kb', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "vision-kb: leitura" on storage.objects for select to authenticated using (bucket_id = 'vision-kb' and public.is_active());
create policy "vision-kb: admin grava" on storage.objects for insert to authenticated with check (bucket_id = 'vision-kb' and public.is_admin());
create policy "vision-kb: admin exclui" on storage.objects for delete to authenticated using (bucket_id = 'vision-kb' and public.is_admin());

-- Revisões copiam também os campos de identificação
create or replace function public.create_report_revision(p_report_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare src public.reports; new_id uuid := gen_random_uuid();
begin
  if not public.is_active() then raise exception 'Não autorizado'; end if;
  select * into src from public.reports where id = p_report_id;
  if not found then raise exception 'Relatório não encontrado'; end if;

  insert into public.report_revisions (report_id, revisao, snapshot)
  select src.id, src.revisao, to_jsonb(r) || jsonb_build_object(
    'measurements', (select jsonb_agg(m) from public.report_measurements m where m.report_id = src.id),
    'geometry', (select to_jsonb(g) from public.rotor_geometries g where g.report_id = src.id),
    'photos', (select jsonb_agg(p) from public.report_photos p where p.report_id = src.id))
  from public.reports r where r.id = src.id;

  insert into public.reports (id, numero, revisao, parent_id, op, client_id, equipment_id, data, operador,
    equipamento_ident, grupo, tipo_rotor, descricao_servico, rpm_trabalho, rpm_ensaio, peso_kg, potencia_cv,
    grau_g, tipo_balanceamento, observacoes, recomendacoes, norma, resp_execucao, resp_conferencia,
    status, demonstrativo, created_by, tol_regra, tol_p1_pct, tol_homologada, u_residual,
    fabricante, modelo, numero_serie, descricao_componente, identificacao_ia)
  values (new_id, src.numero,
    (select coalesce(max(revisao), 0) + 1 from public.reports where numero = src.numero),
    src.id, src.op, src.client_id, src.equipment_id, src.data, src.operador,
    src.equipamento_ident, src.grupo, src.tipo_rotor, src.descricao_servico, src.rpm_trabalho, src.rpm_ensaio,
    src.peso_kg, src.potencia_cv, src.grau_g, src.tipo_balanceamento, src.observacoes, src.recomendacoes,
    src.norma, src.resp_execucao, src.resp_conferencia, 'rascunho', src.demonstrativo, auth.uid(),
    src.tol_regra, src.tol_p1_pct, src.tol_homologada, src.u_residual,
    src.fabricante, src.modelo, src.numero_serie, src.descricao_componente, src.identificacao_ia);

  perform set_config('eqb.copiando_revisao', '1', true);
  insert into public.report_measurements (report_id, plano, inicial, ang_inicial, final, ang_final, tolerancia,
    tolerancia_calc, tolerancia_manual, justificativa, ajustado_por, ajustado_em)
    select new_id, plano, inicial, ang_inicial, final, ang_final, tolerancia,
      tolerancia_calc, tolerancia_manual, justificativa, ajustado_por, ajustado_em
    from public.report_measurements where report_id = src.id;
  perform set_config('eqb.copiando_revisao', '0', true);

  insert into public.rotor_geometries (report_id, configuracao, dist_a, dist_b, dist_c, raio_p1, raio_p2)
    select new_id, configuracao, dist_a, dist_b, dist_c, raio_p1, raio_p2 from public.rotor_geometries where report_id = src.id;
  insert into public.report_photos (report_id, storage_path, legenda, ordem, principal, width, height)
    select new_id, storage_path, legenda, ordem, principal, width, height from public.report_photos where report_id = src.id;
  return new_id;
end $$;
