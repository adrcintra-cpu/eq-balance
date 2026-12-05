-- Tolerância automática por plano + ajuste manual justificado.

-- Configuração da regra de distribuição
alter table public.company_settings drop constraint if exists company_settings_regra_tolerancia_check;
alter table public.company_settings
  alter column regra_tolerancia set default 'igual',
  add constraint company_settings_regra_tolerancia_check check (regra_tolerancia in ('igual','percentual','manual')),
  add column if not exists tol_p1_pct numeric not null default 50 check (tol_p1_pct between 0 and 100),
  add column if not exists regra_homologada boolean not null default false;
update public.company_settings set regra_tolerancia = 'igual' where id = 1 and regra_tolerancia = 'manual';

-- Registro da regra aplicada em cada relatório
alter table public.reports
  add column if not exists tol_regra text not null default 'manual' check (tol_regra in ('igual','percentual','manual')),
  add column if not exists tol_p1_pct numeric not null default 50,
  add column if not exists tol_homologada boolean not null default false,
  add column if not exists u_residual numeric;

-- Valor calculado × adotado, e trilha do ajuste manual
alter table public.report_measurements
  add column if not exists tolerancia_calc numeric,
  add column if not exists tolerancia_manual boolean not null default false,
  add column if not exists justificativa text not null default '',
  add column if not exists ajustado_por text,
  add column if not exists ajustado_em timestamptz;

alter table public.report_measurements
  add constraint ajuste_manual_justificado
  check (not tolerancia_manual or length(trim(justificativa)) >= 10);

-- Ajuste manual: somente administrador (responsável técnico)
create or replace function public.guard_manual_tolerance() returns trigger
language plpgsql as $$
begin
  if current_setting('eqb.copiando_revisao', true) = '1' then return new; end if;
  if new.tolerancia_manual and not public.is_admin() then
    if tg_op = 'INSERT'
       or old.tolerancia_manual is distinct from new.tolerancia_manual
       or old.tolerancia is distinct from new.tolerancia
       or old.justificativa is distinct from new.justificativa then
      raise exception 'Somente o responsável técnico (administrador) pode ajustar tolerâncias manualmente.';
    end if;
  end if;
  return new;
end $$;
create trigger measurements_manual_guard before insert or update on public.report_measurements
  for each row execute function public.guard_manual_tolerance();

-- Revisões passam a copiar os novos campos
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
    status, demonstrativo, created_by, tol_regra, tol_p1_pct, tol_homologada, u_residual)
  values (new_id, src.numero,
    (select coalesce(max(revisao), 0) + 1 from public.reports where numero = src.numero),
    src.id, src.op, src.client_id, src.equipment_id, src.data, src.operador,
    src.equipamento_ident, src.grupo, src.tipo_rotor, src.descricao_servico, src.rpm_trabalho, src.rpm_ensaio,
    src.peso_kg, src.potencia_cv, src.grau_g, src.tipo_balanceamento, src.observacoes, src.recomendacoes,
    src.norma, src.resp_execucao, src.resp_conferencia, 'rascunho', src.demonstrativo, auth.uid(),
    src.tol_regra, src.tol_p1_pct, src.tol_homologada, src.u_residual);

  -- security definer: a cópia preserva ajustes manuais já aprovados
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
