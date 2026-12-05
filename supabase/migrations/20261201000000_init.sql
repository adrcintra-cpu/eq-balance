-- EQ Balance — Equilíbrio Preditiva
-- Estrutura inicial: tabelas, relacionamentos, RLS, numeração, revisões e Storage.

create extension if not exists pgcrypto;

-- =========================================================
-- Perfis
-- =========================================================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '',
  email text not null default '',
  role text not null default 'operator' check (role in ('admin','operator')),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and ativo);
$$;

create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and ativo);
$$;

-- novo usuário → perfil; o primeiro usuário do sistema vira administrador
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nome, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nome', split_part(new.email, '@', 1)),
    new.email,
    case when exists (select 1 from public.profiles) then 'operator' else 'admin' end
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- utilitário de datas/autoria
create or replace function public.touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
  end if;
  new.updated_by := auth.uid();
  return new;
end $$;

-- =========================================================
-- Clientes e equipamentos
-- =========================================================
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  razao_social text not null check (length(trim(razao_social)) > 0),
  nome_fantasia text not null default '',
  cnpj text not null default '',
  responsavel text not null default '',
  telefone text not null default '',
  whatsapp text not null default '',
  email text not null default '',
  endereco text not null default '',
  observacoes text not null default '',
  created_by uuid references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger clients_touch before insert or update on public.clients for each row execute function public.touch();

create table public.equipments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  identificacao text not null check (length(trim(identificacao)) > 0),
  grupo text not null default '',
  tipo_rotor text not null default '',
  descricao text not null default '',
  created_by uuid references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.equipments(client_id);
create trigger equipments_touch before insert or update on public.equipments for each row execute function public.touch();

-- =========================================================
-- Configurações da empresa (linha única id = 1)
-- =========================================================
create table public.company_settings (
  id int primary key default 1 check (id = 1),
  nome_fantasia text not null default 'Equilíbrio Preditiva',
  razao_social text not null default 'Equilíbrio Service Ltda.',
  cnpj text not null default '',
  endereco text not null default 'Rua Oswaldo João Hergert, 1041 – Jardim Santa Adélia – CEP 13.482-751 – Limeira/SP',
  telefone text not null default '(19) 3495-0176',
  whatsapp text not null default '',
  email text not null default '',
  site text not null default 'equilibrio-preditiva.vercel.app',
  logo text,
  timbrado text,
  numero_prefixo text not null default 'EQ',
  numero_proximo int not null default 1 check (numero_proximo > 0),
  numero_digitos int not null default 4 check (numero_digitos between 1 and 8),
  graus_qualidade numeric[] not null default '{0.4,1,2.5,6.3,16,40,100,250,630,1600,4000}',
  pi_modo text not null default 'planilha' check (pi_modo in ('planilha','exato')),
  regra_tolerancia text not null default 'manual' check (regra_tolerancia in ('manual','igual')),
  norma_padrao text not null default 'ISO 1940-1',
  observacoes_padrao text not null default 'O rotor foi balanceado conforme norma ISO 1940. O cubo do parafusado no rotor não pode ser solto. A desatenção a esta observação resultará na perda do balanceamento!',
  recomendacoes_padrao text not null default '',
  texto_rodape text not null default '',
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
insert into public.company_settings (id) values (1);

-- =========================================================
-- Relatórios
-- =========================================================
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  numero text,
  revisao int not null default 0 check (revisao >= 0),
  parent_id uuid references public.reports(id),
  op text not null default '',
  client_id uuid references public.clients(id) on delete restrict,
  equipment_id uuid references public.equipments(id) on delete restrict,
  data timestamptz not null default now(),
  operador text not null default '',
  equipamento_ident text not null default '',
  grupo text not null default '',
  tipo_rotor text not null default '',
  descricao_servico text not null default '',
  rpm_trabalho numeric check (rpm_trabalho is null or rpm_trabalho > 0),
  rpm_ensaio numeric check (rpm_ensaio is null or rpm_ensaio > 0),
  peso_kg numeric check (peso_kg is null or peso_kg > 0),
  potencia_cv numeric check (potencia_cv is null or potencia_cv >= 0),
  grau_g numeric check (grau_g is null or grau_g > 0),
  tipo_balanceamento text not null default 'dinamico'
    check (tipo_balanceamento in ('estatico','dinamico','estatico_momento','estatico_dinamico')),
  observacoes text not null default '',
  recomendacoes text not null default '',
  norma text not null default '',
  resp_execucao text not null default '',
  resp_conferencia text not null default '',
  data_aprovacao timestamptz,
  status text not null default 'rascunho' check (status in ('rascunho','aguardando','aprovado','reprovado')),
  arquivado boolean not null default false,
  demonstrativo boolean not null default false,
  created_by uuid references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (numero, revisao)
);
create index on public.reports(client_id);
create index on public.reports(data desc);
create index on public.reports(status);
create trigger reports_touch before insert or update on public.reports for each row execute function public.touch();

-- numeração automática: PREFIXO-ANO-0001
create or replace function public.assign_report_number() returns trigger
language plpgsql security definer set search_path = public as $$
declare s public.company_settings;
begin
  if new.numero is null or new.numero = '' then
    update public.company_settings set numero_proximo = numero_proximo + 1 where id = 1
      returning * into s;
    new.numero := s.numero_prefixo || '-' || to_char(now(), 'YYYY') || '-' ||
                  lpad((s.numero_proximo - 1)::text, s.numero_digitos, '0');
  end if;
  return new;
end $$;
create trigger reports_number before insert on public.reports for each row execute function public.assign_report_number();

-- relatório aprovado é imutável (exceto arquivar). Alterações = nova revisão.
create or replace function public.lock_approved_report() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'aprovado' then raise exception 'APROVADO_BLOQUEADO'; end if;
    return old;
  end if;
  if old.status = 'aprovado' then
    if (to_jsonb(new) - 'arquivado' - 'updated_at' - 'updated_by') <> (to_jsonb(old) - 'arquivado' - 'updated_at' - 'updated_by') then
      raise exception 'APROVADO_BLOQUEADO';
    end if;
  end if;
  -- aprovar/reprovar é exclusivo do administrador
  if new.status in ('aprovado','reprovado') and new.status is distinct from old.status and not public.is_admin() then
    raise exception 'Somente administradores podem aprovar ou reprovar relatórios.';
  end if;
  return new;
end $$;
create trigger reports_lock before update or delete on public.reports for each row execute function public.lock_approved_report();

create or replace function public.report_is_editable(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select status <> 'aprovado' from public.reports where id = rid), true);
$$;

create table public.report_measurements (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  plano text not null check (plano in ('P1','P2')),
  inicial numeric check (inicial is null or inicial >= 0),
  ang_inicial numeric check (ang_inicial is null or (ang_inicial >= 0 and ang_inicial < 360)),
  final numeric check (final is null or final >= 0),
  ang_final numeric check (ang_final is null or (ang_final >= 0 and ang_final < 360)),
  tolerancia numeric check (tolerancia is null or tolerancia > 0),
  updated_at timestamptz not null default now(),
  unique (report_id, plano)
);

create table public.rotor_geometries (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null unique references public.reports(id) on delete cascade,
  configuracao text not null default 'entre_mancais'
    check (configuracao in ('entre_mancais','balanco_duplo','balanco_esquerda','balanco_direita')),
  dist_a numeric check (dist_a is null or dist_a > 0),
  dist_b numeric check (dist_b is null or dist_b > 0),
  dist_c numeric check (dist_c is null or dist_c > 0),
  raio_p1 numeric check (raio_p1 is null or raio_p1 > 0),
  raio_p2 numeric check (raio_p2 is null or raio_p2 > 0),
  updated_at timestamptz not null default now()
);

create table public.report_photos (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  storage_path text not null,
  legenda text not null default '',
  ordem int not null default 0,
  principal boolean not null default false,
  width int,
  height int,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.report_photos(report_id);

create or replace function public.max_photos() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.report_photos where report_id = new.report_id) >= 5 then
    raise exception 'Limite de 5 fotografias por relatório.';
  end if;
  return new;
end $$;
create trigger report_photos_max before insert on public.report_photos for each row execute function public.max_photos();

-- bloqueia filhos de relatório aprovado
create or replace function public.lock_children() returns trigger language plpgsql as $$
declare rid uuid := coalesce(new.report_id, old.report_id);
begin
  if not public.report_is_editable(rid) then raise exception 'APROVADO_BLOQUEADO'; end if;
  return coalesce(new, old);
end $$;
create trigger measurements_lock before insert or update or delete on public.report_measurements for each row execute function public.lock_children();
create trigger geometries_lock before insert or update or delete on public.rotor_geometries for each row execute function public.lock_children();
create trigger photos_lock before insert or update or delete on public.report_photos for each row execute function public.lock_children();

-- =========================================================
-- Revisões: snapshot imutável + nova cópia em rascunho
-- =========================================================
create table public.report_revisions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  revisao int not null,
  snapshot jsonb not null,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);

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
    status, demonstrativo, created_by)
  values (new_id, src.numero,
    (select coalesce(max(revisao), 0) + 1 from public.reports where numero = src.numero),
    src.id, src.op, src.client_id, src.equipment_id, src.data, src.operador,
    src.equipamento_ident, src.grupo, src.tipo_rotor, src.descricao_servico, src.rpm_trabalho, src.rpm_ensaio,
    src.peso_kg, src.potencia_cv, src.grau_g, src.tipo_balanceamento, src.observacoes, src.recomendacoes,
    src.norma, src.resp_execucao, src.resp_conferencia, 'rascunho', src.demonstrativo, auth.uid());

  insert into public.report_measurements (report_id, plano, inicial, ang_inicial, final, ang_final, tolerancia)
    select new_id, plano, inicial, ang_inicial, final, ang_final, tolerancia from public.report_measurements where report_id = src.id;
  insert into public.rotor_geometries (report_id, configuracao, dist_a, dist_b, dist_c, raio_p1, raio_p2)
    select new_id, configuracao, dist_a, dist_b, dist_c, raio_p1, raio_p2 from public.rotor_geometries where report_id = src.id;
  -- fotos: novos registros apontando para os mesmos arquivos (não são apagados enquanto referenciados)
  insert into public.report_photos (report_id, storage_path, legenda, ordem, principal, width, height)
    select new_id, storage_path, legenda, ordem, principal, width, height from public.report_photos where report_id = src.id;
  return new_id;
end $$;

create or replace function public.report_revision_chain(p_report_id uuid)
returns table (id uuid, revisao int, created_at timestamptz, status text)
language sql stable security definer set search_path = public as $$
  select r.id, r.revisao, r.created_at, r.status from public.reports r
  where r.numero = (select numero from public.reports where id = p_report_id) and r.id <> p_report_id
  order by r.revisao;
$$;

-- =========================================================
-- RLS
-- =========================================================
alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.equipments enable row level security;
alter table public.company_settings enable row level security;
alter table public.reports enable row level security;
alter table public.report_measurements enable row level security;
alter table public.rotor_geometries enable row level security;
alter table public.report_photos enable row level security;
alter table public.report_revisions enable row level security;

-- perfis
create policy "perfis: leitura" on public.profiles for select to authenticated using (public.is_active() or id = auth.uid());
create policy "perfis: admin altera" on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "perfis: usuário altera o próprio nome" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and role = (select role from public.profiles where id = auth.uid()) and ativo);

-- clientes / equipamentos: todos os usuários ativos leem e gravam; excluir só admin
create policy "clientes: leitura" on public.clients for select to authenticated using (public.is_active());
create policy "clientes: inserir" on public.clients for insert to authenticated with check (public.is_active());
create policy "clientes: alterar" on public.clients for update to authenticated using (public.is_active());
create policy "clientes: excluir" on public.clients for delete to authenticated using (public.is_admin());

create policy "equip: leitura" on public.equipments for select to authenticated using (public.is_active());
create policy "equip: inserir" on public.equipments for insert to authenticated with check (public.is_active());
create policy "equip: alterar" on public.equipments for update to authenticated using (public.is_active());
create policy "equip: excluir" on public.equipments for delete to authenticated using (public.is_admin());

-- configurações
create policy "config: leitura" on public.company_settings for select to authenticated using (public.is_active());
create policy "config: admin" on public.company_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- relatórios
create policy "rel: leitura" on public.reports for select to authenticated using (public.is_active());
create policy "rel: inserir" on public.reports for insert to authenticated with check (public.is_active());
create policy "rel: alterar" on public.reports for update to authenticated using (public.is_active());
create policy "rel: excluir rascunho (admin)" on public.reports for delete to authenticated using (public.is_admin() and status = 'rascunho');

create policy "med: tudo" on public.report_measurements for all to authenticated using (public.is_active()) with check (public.is_active());
create policy "geo: tudo" on public.rotor_geometries for all to authenticated using (public.is_active()) with check (public.is_active());
create policy "fotos: tudo" on public.report_photos for all to authenticated using (public.is_active()) with check (public.is_active());
create policy "revisoes: leitura" on public.report_revisions for select to authenticated using (public.is_active());
-- report_revisions só recebe inserts pela função security definer

-- =========================================================
-- Storage (privado)
-- =========================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('report-photos', 'report-photos', false, 8388608, array['image/jpeg','image/png','image/webp']),
  ('branding', 'branding', false, 5242880, array['image/jpeg','image/png','image/svg+xml','image/webp'])
on conflict (id) do nothing;

create policy "fotos storage: leitura" on storage.objects for select to authenticated
  using (bucket_id = 'report-photos' and public.is_active());
create policy "fotos storage: upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'report-photos' and public.is_active());
create policy "fotos storage: atualizar" on storage.objects for update to authenticated
  using (bucket_id = 'report-photos' and public.is_active());
create policy "fotos storage: excluir" on storage.objects for delete to authenticated
  using (bucket_id = 'report-photos' and public.is_active());

create policy "branding: leitura" on storage.objects for select to authenticated
  using (bucket_id = 'branding' and public.is_active());
create policy "branding: admin grava" on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and public.is_admin());
create policy "branding: admin exclui" on storage.objects for delete to authenticated
  using (bucket_id = 'branding' and public.is_admin());
