-- Relatório DEMONSTRATIVO (Sillman / Fancoil 28), baseado no protocolo anexado.
-- Tolerâncias calculadas pela regra 50/50 (hipótese de teste), sem ajuste para coincidir com o protocolo (1,4 g).
-- Rode depois de criar o primeiro usuário (administrador) no Supabase Auth.
do $$
declare c uuid; e uuid; r uuid := gen_random_uuid();
begin
  insert into public.clients (razao_social, nome_fantasia, observacoes)
    values ('Sillman (demonstrativo)', 'Sillman', 'Cliente demonstrativo') returning id into c;
  insert into public.equipments (client_id, identificacao, grupo, tipo_rotor)
    values (c, 'Fancoil 28', 'Exaustor', 'Rotor / Eixo e Polia') returning id into e;
  insert into public.reports (id, numero, op, client_id, equipment_id, data, operador, equipamento_ident, grupo, tipo_rotor,
    descricao_servico, rpm_trabalho, rpm_ensaio, peso_kg, potencia_cv, grau_g, tipo_balanceamento, norma,
    observacoes, resp_execucao, status, demonstrativo, tol_regra, tol_p1_pct, tol_homologada, u_residual)
  values (r, 'EQ-DEMO-0001', '08056', c, e, '2026-11-03 10:00-03', 'Fabricio', 'Fancoil 28', 'Exaustor', 'Rotor / Eixo e Polia',
    'Balanceamento dinâmico em dois planos do conjunto rotor, eixo e polia.', 3600, 320, 30, 30, 6.3, 'dinamico', 'ISO 1940-1',
    'O rotor foi balanceado conforme norma ISO 1940. O cubo do parafusado no rotor não pode ser solto. A desatenção a esta observação resultará na perda do balanceamento!',
    'Fabricio', 'aguardando', true, 'igual', 50, false, 6.3 * 30000 / (3600 * 2 * 3.14 / 60));
  insert into public.report_measurements (report_id, plano, inicial, ang_inicial, final, ang_final, tolerancia, tolerancia_calc) values
    (r, 'P1', 45, 32, 0.9, 16, 0.5 * 6.3 * 30000 / (3600 * 2 * 3.14 / 60) / 200, 0.5 * 6.3 * 30000 / (3600 * 2 * 3.14 / 60) / 200),
    (r, 'P2', 55, 220, 0.7, 273, 0.5 * 6.3 * 30000 / (3600 * 2 * 3.14 / 60) / 200, 0.5 * 6.3 * 30000 / (3600 * 2 * 3.14 / 60) / 200);
  insert into public.rotor_geometries (report_id, configuracao, dist_a, dist_b, dist_c, raio_p1, raio_p2)
    values (r, 'balanco_duplo', 260, 50, 240, 200, 200);
end $$;
