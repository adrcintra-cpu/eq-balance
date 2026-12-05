-- Importação de clientes em massa: consumo da IA separado por recurso.
alter table public.ai_usage
  add column if not exists recurso text not null default 'eq_vision' check (recurso in ('eq_vision','clientes'));
create index if not exists ai_usage_recurso_idx on public.ai_usage(user_id, recurso, created_at desc);

-- Evita cadastrar o mesmo CNPJ/CPF duas vezes (ignora vazios).
create unique index if not exists clients_cnpj_unico
  on public.clients ((regexp_replace(cnpj, '\D', '', 'g')))
  where regexp_replace(cnpj, '\D', '', 'g') <> '';
