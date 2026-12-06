/**
 * Conferência antes da aprovação.
 *  • "erro": impede aprovar (falta dado essencial para o relatório ter valor técnico);
 *  • "alerta": valor suspeito — o responsável técnico confirma que conferiu;
 *  • "info": apenas para conhecimento.
 * Nada aqui altera dados: só aponta o que olhar.
 */
import type { Report } from '../types';
import { planeStatus, usesTwoPlanes } from './calc';
import { fmtNum } from './format';

export type CheckLevel = 'erro' | 'alerta' | 'info';
export interface Check { level: CheckLevel; text: string }

export function approvalChecks(r: Report): Check[] {
  const out: Check[] = [];
  const add = (level: CheckLevel, text: string) => out.push({ level, text });
  const two = usesTwoPlanes(r.tipo_balanceamento);
  const planes = two ? [['P1', r.p1], ['P2', r.p2]] as const : [['P1', r.p1]] as const;

  // ---- essenciais
  if (!r.client_id) add('erro', 'Relatório sem cliente.');
  if (!r.equipamento_ident.trim()) add('erro', 'Identificação do equipamento não preenchida.');
  if (!(r.rpm_trabalho && r.rpm_trabalho > 0)) add('erro', 'Rotação de trabalho não informada.');
  if (!(r.peso_kg && r.peso_kg > 0)) add('erro', 'Peso do rotor não informado.');
  if (!(r.grau_g && r.grau_g > 0)) add('erro', 'Grau de qualidade (G) não informado.');
  for (const [n, m] of planes) {
    if (m.final == null) add('erro', `${n}: desbalanceamento final (residual) não informado.`);
    if (!(m.tolerancia && m.tolerancia > 0)) add('erro', `${n}: tolerância não calculada.`);
    if (m.tolerancia_manual && (m.justificativa ?? '').trim().length < 10) add('erro', `${n}: tolerância ajustada manualmente sem justificativa.`);
  }

  // ---- valores suspeitos
  if (r.rpm_trabalho && r.rpm_trabalho > 0 && r.rpm_trabalho < 100)
    add('alerta', `Rotação de trabalho de ${fmtNum(r.rpm_trabalho, 0)} RPM é muito baixa para um rotor industrial — confira se não faltaram dígitos.`);
  if (r.rpm_trabalho && r.rpm_ensaio && r.rpm_trabalho < r.rpm_ensaio / 3)
    add('alerta', `Rotação de trabalho (${fmtNum(r.rpm_trabalho, 0)} RPM) muito menor que a de ensaio (${fmtNum(r.rpm_ensaio, 0)} RPM).`);
  if (r.rpm_trabalho && r.rpm_trabalho > 30000) add('alerta', `Rotação de trabalho de ${fmtNum(r.rpm_trabalho, 0)} RPM é incomum — confira.`);
  if (r.peso_kg && r.peso_kg > 50000) add('alerta', `Peso de ${fmtNum(r.peso_kg, 0)} kg é incomum — confira a unidade (kg).`);
  for (const [n, m] of planes) {
    // tolerância maior que 0,1% da massa do rotor indica dado de entrada errado (ex.: RPM)
    if (m.tolerancia && r.peso_kg && m.tolerancia > r.peso_kg * 1000 * 0.001)
      add('alerta', `${n}: tolerância de ${fmtNum(m.tolerancia, 1)} g é alta para um rotor de ${fmtNum(r.peso_kg, 0)} kg — confira rotação, peso e raio.`);
    if (m.inicial != null && m.final != null && m.final > m.inicial)
      add('alerta', `${n}: residual final (${fmtNum(m.final, 2)} g) maior que o inicial (${fmtNum(m.inicial, 2)} g).`);
    if (planeStatus(m) === 'acima') add('alerta', `${n}: resultado ACIMA da tolerância — o relatório vai registrar reprovação técnica do plano.`);
    if (m.tolerancia_manual) add('info', `${n}: tolerância ajustada manualmente (${(m.justificativa ?? '').trim().slice(0, 80)}).`);
  }

  // ---- informativos
  if (!r.photos.length) add('info', 'Sem fotos no relatório.');
  if (!r.resp_execucao.trim()) add('info', 'Responsável pela execução não preenchido.');
  if (two && !r.tol_homologada && r.tol_regra !== 'manual') add('info', 'Distribuição da tolerância entre P1/P2 ainda é hipótese pendente de homologação (aparece assim no PDF).');
  return out;
}

export const hasBlocking = (c: Check[]) => c.some((x) => x.level === 'erro');
export const hasWarnings = (c: Check[]) => c.some((x) => x.level === 'alerta');
