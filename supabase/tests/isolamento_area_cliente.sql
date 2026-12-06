-- Teste de isolamento da área do cliente. Tudo é desfeito no final (RAISE EXCEPTION).
do $$
declare
  ca uuid; cb uuid; ra uuid; rb uuid; rc uuid; u uuid := gen_random_uuid(); u2 uuid := gen_random_uuid();
  out text := ''; n int; b boolean; ok_err boolean;
begin
  insert into public.clients (razao_social) values ('TESTE A') returning id into ca;
  insert into public.clients (razao_social) values ('TESTE B') returning id into cb;
  insert into public.reports (client_id, status, equipamento_ident) values (ca, 'aprovado', 'EQ-A') returning id into ra;
  insert into public.reports (client_id, status, equipamento_ident) values (cb, 'aprovado', 'EQ-B') returning id into rb;
  insert into public.reports (client_id, status, equipamento_ident) values (ca, 'rascunho', 'EQ-A-RASC') returning id into rc;
  insert into public.report_pdfs (report_id) values (ra), (rb);
  insert into storage.objects (bucket_id, name) values ('report-pdfs', ca::text||'/'||ra::text||'.pdf'), ('report-pdfs', cb::text||'/'||rb::text||'.pdf');
  -- usuário de cliente (como o convite cria) e um cadastro "aberto" qualquer
  insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data) values
    (u, 'cliente-teste@exemplo.com', 'authenticated', 'authenticated', '{"portal":"cliente"}', '{}'),
    (u2, 'estranho@exemplo.com', 'authenticated', 'authenticated', '{}', '{}');
  insert into public.client_users (user_id, client_id, email) values (u, ca, 'cliente-teste@exemplo.com');
  select role || '/' || ativo into out from public.profiles where id = u;
  out := 'perfil_cliente=' || out;
  out := out || ' | cadastro_aberto=' || (select role || '/' || ativo from public.profiles where id = u2);

  -- entra como o usuário do cliente A
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  out := out || ' | is_active=' || public.is_active();
  out := out || ' | clients=' || (select count(*) from public.clients);
  out := out || ' | reports=' || (select count(*) from public.reports);
  out := out || ' | equipments=' || (select count(*) from public.equipments);
  out := out || ' | settings=' || (select count(*) from public.company_settings);
  out := out || ' | profiles=' || (select count(*) from public.profiles);
  out := out || ' | client_users=' || (select count(*) from public.client_users);
  out := out || ' | report_pdfs=' || (select count(*) from public.report_pdfs);
  out := out || ' | portal_reports=' || (select string_agg(equipamento, ',') from public.portal_reports());
  out := out || ' | pdfs_storage=' || (select count(*) from storage.objects where bucket_id = 'report-pdfs');
  out := out || ' | fotos_storage=' || (select count(*) from storage.objects where bucket_id = 'report-photos');
  out := out || ' | ctx=' || (public.portal_context()->'empresas'->0->>'razao_social');
  begin
    perform * from public.portal_reports(cb);
    out := out || ' | pedir_B=PERMITIU(FALHA)';
  exception when others then out := out || ' | pedir_B=bloqueado';
  end;
  begin
    update public.reports set observacoes = 'x' where id = ra;
    get diagnostics n = row_count;
    out := out || ' | update_rel=' || n;
  exception when others then out := out || ' | update_rel=erro';
  end;
  begin
    update public.profiles set role = 'admin' where id = u;
    get diagnostics n = row_count;
    out := out || ' | virar_admin=' || n;
  exception when others then out := out || ' | virar_admin=bloqueado';
  end;
  begin
    insert into public.client_users (user_id, client_id, email) values (u, cb, 'x@x.com');
    out := out || ' | auto_vincular_B=PERMITIU(FALHA)';
  exception when others then out := out || ' | auto_vincular_B=bloqueado';
  end;
  raise exception 'RESULTADO_TESTE: %', out;
end $$;
