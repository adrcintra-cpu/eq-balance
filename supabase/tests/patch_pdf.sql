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

