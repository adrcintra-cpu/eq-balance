-- EQ Balance — Área do cliente
-- 1) Separa equipe (admin/operador) de usuários de clientes: só a equipe acessa o sistema interno.
-- 2) Novos usuários da equipe entram BLOQUEADOS até o administrador liberar (fecha cadastro aberto).
-- 3) Usuários de clientes (papel 'cliente') só enxergam relatórios APROVADOS da própria empresa,
--    e apenas por funções controladas (portal_*), nunca as tabelas internas.
-- 4) Cópia fixa do PDF aprovado no bucket privado 'report-pdfs'.

-- =========================================================
-- Papéis
-- =========================================================
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.profiles drop constraint %I', c);
  end loop;
end $$;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','operator','cliente'));

-- "ativo" passa a significar: membro ATIVO DA EQUIPE. Todas as políticas internas usam esta função,
-- então usuários de clientes ficam automaticamente fora de clientes, relatórios, fotos, IA etc.
create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and ativo and role in ('admin','operator'));
$$;

create or replace function public.is_client_user() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and ativo and role = 'cliente');
$$;

-- Novo usuário:
--  • primeiro usuário do sistema → administrador ativo;
--  • criado pelo servidor para a área do cliente (app_metadata.portal = 'cliente', que só o servidor
--    consegue definir) → papel 'cliente';
--  • qualquer outro → operador BLOQUEADO, aguardando liberação do administrador.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  primeiro boolean := not exists (select 1 from public.profiles);
  portal boolean := coalesce(new.raw_app_meta_data->>'portal', '') = 'cliente';
begin
  insert into public.profiles (id, nome, email, role, ativo)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'nome', ''), split_part(new.email, '@', 1)),
    new.email,
    case when primeiro then 'admin' when portal then 'cliente' else 'operator' end,
    primeiro or portal
  );
  return new;
end $$;

-- Administrador não pode transformar alguém em 'cliente' pela tela de usuários (isso é feito pelo convite).
create or replace function public.guard_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- servidor (service role)
  if new.role is distinct from old.role and (old.role = 'cliente' or new.role = 'cliente') then
    raise exception 'O papel de usuário de cliente é definido pelo convite da área do cliente.';
  end if;
  if new.id = auth.uid() and (new.role is distinct from old.role or new.ativo is distinct from old.ativo) then
    raise exception 'Você não pode alterar o próprio papel ou bloquear a si mesmo.';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile_role();

-- =========================================================
-- Vínculo usuário ↔ empresa cliente
-- =========================================================
create table if not exists public.client_users (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  nome text not null default '',
  email text not null,
  ativo boolean not null default true,
  convidado_por uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  ultimo_acesso timestamptz,
  primary key (user_id, client_id)
);
create index if not exists client_users_client on public.client_users(client_id);
alter table public.client_users enable row level security;

create policy "acesso cliente: equipe lê" on public.client_users for select to authenticated using (public.is_active());
create policy "acesso cliente: admin altera" on public.client_users for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "acesso cliente: admin remove" on public.client_users for delete to authenticated using (public.is_admin());
-- inserções só pelo servidor (convite), com service role

create or replace function public.my_client_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select cu.client_id
  from public.client_users cu
  join public.profiles p on p.id = cu.user_id
  where cu.user_id = auth.uid() and cu.ativo and p.ativo and p.role = 'cliente';
$$;

-- =========================================================
-- PDF publicado (cópia fixa do relatório aprovado)
-- =========================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-pdfs', 'report-pdfs', false, 26214400, array['application/pdf'])
on conflict (id) do nothing;

create table if not exists public.report_pdfs (
  report_id uuid primary key references public.reports(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  path text not null unique,
  file_name text not null default '',
  bytes int,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  notificado_em timestamptz,
  notificados int not null default 0
);
alter table public.report_pdfs enable row level security;

-- só relatório aprovado é publicado; cliente e caminho vêm do próprio relatório (não do navegador)
create or replace function public.report_pdfs_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare r public.reports;
begin
  select * into r from public.reports where id = new.report_id;
  if r.id is null or r.status <> 'aprovado' then raise exception 'Somente relatórios aprovados vão para a área do cliente.'; end if;
  if r.client_id is null then raise exception 'Relatório sem cliente.'; end if;
  new.client_id := r.client_id;
  new.path := r.client_id::text || '/' || r.id::text || '.pdf';
  return new;
end $$;
drop trigger if exists report_pdfs_check on public.report_pdfs;
create trigger report_pdfs_check before insert or update on public.report_pdfs for each row execute function public.report_pdfs_check();

create policy "pdf publicado: equipe lê" on public.report_pdfs for select to authenticated using (public.is_active());
create policy "pdf publicado: equipe publica" on public.report_pdfs for insert to authenticated with check (public.is_active());
create policy "pdf publicado: admin atualiza" on public.report_pdfs for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "pdf publicado: admin remove" on public.report_pdfs for delete to authenticated using (public.is_admin());

create policy "report-pdfs: equipe lê" on storage.objects for select to authenticated
  using (bucket_id = 'report-pdfs' and public.is_active());
create policy "report-pdfs: equipe grava" on storage.objects for insert to authenticated
  with check (bucket_id = 'report-pdfs' and public.is_active());
create policy "report-pdfs: admin substitui" on storage.objects for update to authenticated
  using (bucket_id = 'report-pdfs' and public.is_admin());
create policy "report-pdfs: admin exclui" on storage.objects for delete to authenticated
  using (bucket_id = 'report-pdfs' and public.is_admin());
-- cliente: só baixa PDF publicado de relatório aprovado e não arquivado da própria empresa
-- (função security definer: o cliente não lê report_pdfs/reports diretamente)
create or replace function public.can_download_report_pdf(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.report_pdfs rp join public.reports r on r.id = rp.report_id
    where rp.path = p_name and r.status = 'aprovado' and not r.arquivado and not r.demonstrativo
      and rp.client_id in (select public.my_client_ids())
  );
$$;
drop policy if exists "report-pdfs: cliente baixa os seus" on storage.objects;
create policy "report-pdfs: cliente baixa os seus" on storage.objects for select to authenticated
  using (bucket_id = 'report-pdfs' and public.can_download_report_pdf(name));

-- =========================================================
-- Funções do portal (único caminho de leitura do cliente)
-- =========================================================
create or replace function public.portal_context() returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null or not p.ativo then raise exception 'Não autorizado'; end if;
  if p.role = 'cliente' then
    update public.client_users set ultimo_acesso = now() where user_id = p.id;
    return jsonb_build_object(
      'nome', p.nome, 'email', p.email, 'equipe', false,
      'empresas', coalesce((
        select jsonb_agg(jsonb_build_object('id', c.id, 'razao_social', c.razao_social, 'nome_fantasia', c.nome_fantasia) order by c.razao_social)
        from public.clients c where c.id in (select public.my_client_ids())
      ), '[]'::jsonb));
  end if;
  -- equipe: pode pré-visualizar a área de qualquer cliente
  return jsonb_build_object('nome', p.nome, 'email', p.email, 'equipe', true, 'empresas', '[]'::jsonb);
end $$;

create or replace function public.portal_reports(p_client_id uuid default null)
returns table (
  id uuid, client_id uuid, empresa text, numero text, revisao int, data timestamptz, data_aprovacao timestamptz,
  equipment_id uuid, equipamento text, grupo text, tipo_rotor text, tipo_balanceamento text, descricao_servico text,
  rpm_trabalho numeric, peso_kg numeric, grau_g numeric,
  p1_inicial numeric, p1_final numeric, p1_tolerancia numeric,
  p2_inicial numeric, p2_final numeric, p2_tolerancia numeric,
  pdf_path text, file_name text, publicado_em timestamptz, substituido boolean
)
language plpgsql stable security definer set search_path = public as $$
begin
  if public.is_active() then
    if p_client_id is null then raise exception 'Informe o cliente.'; end if;
  elsif public.is_client_user() then
    if p_client_id is not null and p_client_id not in (select public.my_client_ids()) then raise exception 'Não autorizado'; end if;
  else
    raise exception 'Não autorizado';
  end if;

  return query
  select r.id, r.client_id, coalesce(nullif(c.nome_fantasia, ''), c.razao_social), r.numero, r.revisao, r.data, r.data_aprovacao,
         r.equipment_id, coalesce(nullif(e.identificacao, ''), r.equipamento_ident), r.grupo, r.tipo_rotor, r.tipo_balanceamento, r.descricao_servico,
         r.rpm_trabalho, r.peso_kg, r.grau_g,
         m1.inicial, m1.final, m1.tolerancia,
         m2.inicial, m2.final, m2.tolerancia,
         rp.path, rp.file_name, rp.created_at,
         exists (select 1 from public.reports n where n.parent_id = r.id and n.status = 'aprovado')
  from public.reports r
  join public.report_pdfs rp on rp.report_id = r.id
  join public.clients c on c.id = r.client_id
  left join public.equipments e on e.id = r.equipment_id
  left join public.report_measurements m1 on m1.report_id = r.id and m1.plano = 'P1'
  left join public.report_measurements m2 on m2.report_id = r.id and m2.plano = 'P2'
  where r.status = 'aprovado' and not r.arquivado and not r.demonstrativo
    and (
      (public.is_active() and r.client_id = p_client_id)
      or (not public.is_active() and r.client_id in (select public.my_client_ids()) and (p_client_id is null or r.client_id = p_client_id))
    )
  order by r.data desc, r.numero desc, r.revisao desc;
end $$;

revoke all on function public.portal_context() from public, anon;
revoke all on function public.portal_reports(uuid) from public, anon;
grant execute on function public.portal_context() to authenticated;
grant execute on function public.portal_reports(uuid) to authenticated;

-- =========================================================
-- Registro de e-mails enviados (limite contra abuso; só o servidor acessa)
-- =========================================================
create table if not exists public.portal_email_log (
  id bigint generated always as identity primary key,
  email text not null,
  tipo text not null check (tipo in ('login','convite','aviso')),
  ok boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists portal_email_log_email on public.portal_email_log(email, created_at desc);
alter table public.portal_email_log enable row level security;
create policy "e-mails portal: admin lê" on public.portal_email_log for select to authenticated using (public.is_admin());
