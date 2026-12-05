/**
 * Relatório técnico A4 — @react-pdf/renderer.
 * Fontes Helvetica (padrão PDF, acentuação latina), cabeçalho e rodapé fixos
 * em todas as páginas, numeração "Página X de Y", linhas de tabela que não
 * quebram e imagens com proporção preservada (objectFit: contain).
 */
import { Document, Image, Line, Page, Polygon, Rect, StyleSheet, Svg, Text, View, G } from '@react-pdf/renderer';
import type { Client, CompanySettings, PlaneMeasure, Report } from '../types';
import { BALANCING_LABEL, ROTOR_LABEL, STATUS_LABEL } from '../types';
import { angularVelocity, planeStatus, reductionPct, residualPctOfTolerance, usesTwoPlanes, overallStatus } from '../lib/calc';
import { fmtDate, fmtNum } from '../lib/format';
import { ROTOR_H, ROTOR_W, rotorShapes } from '../lib/rotor';
import { ruleDescription } from '../lib/tolerance';

const INK = '#2a3543';
const BRAND = '#ee8131';
const MUTED = '#677891';
const LINE = '#d3dae2';
const OK = '#15803d';
const BAD = '#b91c1c';

const s = StyleSheet.create({
  page: { paddingTop: 92, paddingBottom: 64, paddingHorizontal: 36, fontFamily: 'Helvetica', fontSize: 9, color: INK, lineHeight: 1.35 },
  bg: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  header: { position: 'absolute', top: 24, left: 36, right: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 10, borderBottomWidth: 2, borderBottomColor: BRAND },
  logo: { height: 30, width: 120, objectFit: 'contain', objectPositionX: 0 },
  hTitle: { fontFamily: 'Helvetica-Bold', fontSize: 12, textAlign: 'right' },
  hMeta: { fontSize: 8, color: MUTED, textAlign: 'right', marginTop: 2 },
  footer: { position: 'absolute', bottom: 22, left: 36, right: 36, borderTopWidth: 0.75, borderTopColor: LINE, paddingTop: 6, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7, color: MUTED },
  section: { marginBottom: 12 },
  sTitle: { fontFamily: 'Helvetica-Bold', fontSize: 9.5, color: INK, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 6, paddingLeft: 6, borderLeftWidth: 3, borderLeftColor: BRAND },
  grid: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 0.75, borderLeftWidth: 0.75, borderColor: LINE },
  cell: { borderRightWidth: 0.75, borderBottomWidth: 0.75, borderColor: LINE, paddingVertical: 4, paddingHorizontal: 6 },
  label: { fontSize: 6.8, color: MUTED, textTransform: 'uppercase', letterSpacing: 0.4 },
  value: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', marginTop: 1 },
  kpiRow: { flexDirection: 'row', gap: 6 },
  kpi: { flex: 1, borderWidth: 0.75, borderColor: LINE, borderRadius: 4, padding: 6 },
  kpiVal: { fontFamily: 'Helvetica-Bold', fontSize: 13, marginTop: 2 },
  th: { backgroundColor: INK, color: '#fff', fontFamily: 'Helvetica-Bold', fontSize: 8 },
  tr: { flexDirection: 'row', borderBottomWidth: 0.75, borderColor: LINE },
  td: { paddingVertical: 4, paddingHorizontal: 6 },
  caption: { fontSize: 7.5, color: MUTED, marginTop: 3 },
  note: { fontSize: 7, color: MUTED, marginTop: 4 },
  badge: { paddingVertical: 2, paddingHorizontal: 6, borderRadius: 3, fontFamily: 'Helvetica-Bold', fontSize: 8 },
  demo: { backgroundColor: '#fde8d6', color: '#90421d', padding: 5, borderRadius: 3, fontSize: 8, marginBottom: 10, textAlign: 'center', fontFamily: 'Helvetica-Bold' },
});

export interface PdfAssets {
  logo: string | null;
  timbrado: string | null;
  photos: { src: string; legenda: string; principal: boolean; w: number; h: number }[];
}

const n = (v: number | null | undefined, d = 2) => fmtNum(v, d);

function KV({ items, cols }: { items: [string, string][]; cols: number }) {
  const w = `${100 / cols}%`;
  return (
    <View style={s.grid}>
      {items.map(([k, v], i) => (
        <View key={i} style={[s.cell, { width: w }]} wrap={false}>
          <Text style={s.label}>{k}</Text>
          <Text style={s.value}>{v || '—'}</Text>
        </View>
      ))}
    </View>
  );
}

function RotorPdf({ r, twoPlanes }: { r: Report; twoPlanes: boolean }) {
  const shapes = rotorShapes({ config: r.geometria, a: r.dist_a, b: r.dist_b, c: r.dist_c, r1: r.raio_p1, r2: twoPlanes ? r.raio_p2 : null });
  const W = 523;
  const H = (W * ROTOR_H) / ROTOR_W;
  return (
    <Svg width={W} height={H} viewBox={`0 0 ${ROTOR_W} ${ROTOR_H}`}>
      {shapes.map((sh, i) => {
        switch (sh.t) {
          case 'line': return <Line key={i} x1={sh.x1} y1={sh.y1} x2={sh.x2} y2={sh.y2} stroke={sh.stroke} strokeWidth={sh.w} strokeDasharray={sh.dash} />;
          case 'rect': return <Rect key={i} x={sh.x} y={sh.y} width={sh.w} height={sh.h} rx={sh.rx} fill={sh.fill} stroke={sh.stroke} strokeWidth={sh.sw} />;
          case 'poly': return <Polygon key={i} points={sh.points.map((p) => p.join(',')).join(' ')} fill={sh.fill} stroke={sh.stroke} strokeWidth={sh.sw} />;
          case 'text': return (
            <Text key={i} x={sh.x} y={sh.y} fill={sh.fill} textAnchor={sh.anchor}
              style={{ fontSize: sh.size, fontFamily: sh.bold ? 'Helvetica-Bold' : 'Helvetica' }}>{sh.text}</Text>
          );
        }
      })}
    </Svg>
  );
}

/** Gráfico de barras vetorial (inicial × final × tolerância) */
function BarsPdf({ planes }: { planes: { name: string; m: PlaneMeasure }[] }) {
  const W = 523, H = 150, padL = 34, padB = 22, padT = 10;
  const max = Math.max(1, ...planes.flatMap((p) => [p.m.inicial ?? 0, p.m.final ?? 0, p.m.tolerancia ?? 0])) * 1.1;
  const y = (v: number) => padT + (H - padB - padT) * (1 - v / max);
  const groupW = (W - padL) / planes.length;
  const bw = Math.min(46, groupW / 5);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  return (
    <Svg width={W} height={H}>
      {ticks.map((t, i) => (
        <G key={i}>
          <Line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="#e8ecf0" strokeWidth={0.75} />
          <Text x={padL - 4} y={y(t) + 2.5} textAnchor="end" style={{ fontSize: 6.5 }} fill={MUTED}>{fmtNum(t, t < 10 ? 1 : 0)}</Text>
        </G>
      ))}
      {planes.map((p, gi) => {
        const st = planeStatus(p.m);
        const cx = padL + groupW * gi + groupW / 2;
        const bars = [
          { v: p.m.inicial ?? 0, c: '#8796ab', l: 'Inicial' },
          { v: p.m.final ?? 0, c: st === 'acima' ? '#dc2626' : st === 'dentro' ? '#16a34a' : BRAND, l: 'Final' },
          { v: p.m.tolerancia ?? 0, c: INK, l: 'Tol.' },
        ];
        return (
          <G key={gi}>
            {bars.map((b, bi) => {
              const x = cx + (bi - 1.5) * (bw + 6) + 3;
              return (
                <G key={bi}>
                  <Rect x={x} y={y(b.v)} width={bw} height={Math.max(0.5, H - padB - y(b.v))} fill={b.c} />
                  <Text x={x + bw / 2} y={y(b.v) - 3} textAnchor="middle" style={{ fontSize: 6.5, fontFamily: 'Helvetica-Bold' }} fill={INK}>{fmtNum(b.v, 2)}</Text>
                </G>
              );
            })}
            <Text x={cx} y={H - 8} textAnchor="middle" style={{ fontSize: 8, fontFamily: 'Helvetica-Bold' }} fill={INK}>{p.name}</Text>
          </G>
        );
      })}
    </Svg>
  );
}

function Legend() {
  const it = [['#8796ab', 'Inicial (g)'], ['#16a34a', 'Final dentro da tolerância'], ['#dc2626', 'Final acima da tolerância'], [INK, 'Tolerância registrada (g)']];
  return (
    <View style={{ flexDirection: 'row', gap: 12, marginTop: 2 }}>
      {it.map(([c, l]) => (
        <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          <View style={{ width: 7, height: 7, backgroundColor: c }} />
          <Text style={{ fontSize: 7, color: MUTED }}>{l}</Text>
        </View>
      ))}
    </View>
  );
}

export function ReportDocument({ r, client, settings, assets }: { r: Report; client: Client | null; settings: CompanySettings; assets: PdfAssets }) {
  const two = usesTwoPlanes(r.tipo_balanceamento);
  const planes = [{ name: 'P1 Esquerdo', m: r.p1 }, ...(two ? [{ name: 'P2 Direito', m: r.p2 }] : [])];
  const omega = angularVelocity(r.rpm_trabalho, settings.pi_modo);
  const manuals = (['p1', 'p2'] as const).filter((k) => (k === 'p1' || two) && r[k].tolerancia_manual);
  const overall = overallStatus(r.p1, r.p2, two);
  const main = assets.photos.find((p) => p.principal) ?? assets.photos[0];
  const others = assets.photos.filter((p) => p !== main);
  const numero = `${r.numero}${r.revisao ? ` rev. ${r.revisao}` : ''}`;
  const contato = [settings.telefone && `Tel. ${settings.telefone}`, settings.whatsapp && `WhatsApp ${settings.whatsapp}`, settings.email, settings.site].filter(Boolean).join(' · ');

  const statusColor = (st: string) => (st === 'dentro' ? OK : st === 'acima' ? BAD : MUTED);
  const statusText = (st: string) => (st === 'dentro' ? 'Dentro da tolerância' : st === 'acima' ? 'Acima da tolerância' : 'Incompleto');

  return (
    <Document title={`Relatório ${numero}`} author={settings.nome_fantasia} subject="Relatório Técnico de Balanceamento" creator="EQ Balance">
      <Page size="A4" style={s.page}>
        {assets.timbrado && <Image src={assets.timbrado} style={s.bg} fixed />}

        <View style={s.header} fixed>
          {assets.logo ? <Image src={assets.logo} style={s.logo} /> : <Text style={{ fontFamily: 'Helvetica-Bold', fontSize: 14 }}>{settings.nome_fantasia}</Text>}
          <View>
            <Text style={s.hTitle}>Relatório Técnico de Balanceamento</Text>
            <Text style={s.hMeta}>Nº {numero}  ·  OP {r.op || '—'}  ·  Emissão {fmtDate(new Date().toISOString())}</Text>
          </View>
        </View>

        <View style={s.footer} fixed>
          <View style={{ maxWidth: '82%' }}>
            <Text style={{ fontFamily: 'Helvetica-Bold', color: INK }}>{settings.razao_social}{settings.cnpj ? ` · CNPJ ${settings.cnpj}` : ''}</Text>
            <Text>{settings.endereco}</Text>
            <Text>{contato}{settings.texto_rodape ? ` · ${settings.texto_rodape}` : ''}</Text>
          </View>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>

        {r.demonstrativo && <Text style={s.demo}>DOCUMENTO COM DADOS DEMONSTRATIVOS</Text>}

        {/* Identificação */}
        <View style={s.section}>
          <Text style={s.sTitle}>Identificação</Text>
          <KV cols={4} items={[
            ['Cliente', client?.razao_social ?? '—'],
            ['Equipamento', r.equipamento_ident],
            ['Grupo', r.grupo],
            ['Tipo de rotor', r.tipo_rotor],
            ['Data do serviço', fmtDate(r.data, true)],
            ['Operador', r.operador],
            ['Tipo de balanceamento', BALANCING_LABEL[r.tipo_balanceamento]],
            ['Ordem de produção', r.op],
          ]} />
          {(r.fabricante || r.modelo || r.numero_serie) ? (
            <View style={{ marginTop: -0.75 }}>
              <KV cols={3} items={[['Fabricante', r.fabricante], ['Modelo', r.modelo], ['Número de série', r.numero_serie]]} />
            </View>
          ) : null}
          {r.descricao_componente ? <Text style={{ marginTop: 5 }}><Text style={{ fontFamily: 'Helvetica-Bold' }}>Componente: </Text>{r.descricao_componente}</Text> : null}
          {r.descricao_servico ? <Text style={{ marginTop: 5 }}><Text style={{ fontFamily: 'Helvetica-Bold' }}>Serviço: </Text>{r.descricao_servico}</Text> : null}
          {r.identificacao_ia ? (
            <Text style={s.note}>Identificação do componente assistida por IA (EQ Vision) e conferida por {r.identificacao_ia.confirmado_por ?? 'operador'} em {fmtDate(r.identificacao_ia.analisado_em)}. Cálculos e resultados não utilizam IA.</Text>
          ) : null}
        </View>

        {/* Fotos */}
        {main && (
          <View style={s.section}>
            <Text style={s.sTitle}>Registro fotográfico</Text>
            <View wrap={false}>
              <View style={{ height: 230, backgroundColor: '#f5f7f9', borderRadius: 3 }}>
                <Image src={main.src} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
              </View>
              <Text style={s.caption}>Foto 1 (principal){main.legenda ? ` — ${main.legenda}` : ''}</Text>
            </View>
            {others.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {others.map((p, i) => (
                  <View key={i} style={{ width: '48.9%' }} wrap={false}>
                    <View style={{ height: 150, backgroundColor: '#f5f7f9', borderRadius: 3 }}>
                      <Image src={p.src} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                    </View>
                    <Text style={s.caption}>Foto {i + 2}{p.legenda ? ` — ${p.legenda}` : ''}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {/* Especificações */}
        <View style={s.section} wrap={false}>
          <Text style={s.sTitle}>Especificações técnicas</Text>
          <View style={[s.kpiRow, { marginBottom: 6 }]}>
            {[
              ['Rotação de trabalho', `${n(r.rpm_trabalho, 0)} RPM`],
              ['Rotação de ensaio', `${n(r.rpm_ensaio, 0)} RPM`],
              ['Peso do rotor', `${n(r.peso_kg)} kg`],
              ['Grau de qualidade', `G ${n(r.grau_g)}`],
            ].map(([k, v]) => (
              <View key={k} style={s.kpi}><Text style={s.label}>{k}</Text><Text style={s.kpiVal}>{v}</Text></View>
            ))}
          </View>
          <KV cols={4} items={[
            ['Potência', `${n(r.potencia_cv)} CV`],
            ['Raio de correção P1', `${n(r.raio_p1)} mm`],
            ['Raio de correção P2', two ? `${n(r.raio_p2)} mm` : '—'],
            ['Velocidade angular w', `${n(omega, 4)} rad/s`],
            ['Distância A', `${n(r.dist_a)} mm`],
            ['Distância B', `${n(r.dist_b)} mm`],
            ['Distância C', `${n(r.dist_c)} mm`],
            ['Norma', r.norma],
          ]} />
          <Text style={s.note}>
            Desbalanceamento residual admissível U = G × M ÷ w = {n(r.u_residual, 2)} g·mm, com w = RPM × 2 × {settings.pi_modo === 'exato' ? 'pi' : '3,14'} ÷ 60.
            {'  '}Tolerância por plano T = fração de U ÷ raio de correção. {ruleDescription(r)}
          </Text>
        </View>

        {/* Geometria */}
        <View style={s.section} wrap={false}>
          <Text style={s.sTitle}>Geometria do rotor — {ROTOR_LABEL[r.geometria]}</Text>
          <View style={{ borderWidth: 0.75, borderColor: LINE, borderRadius: 3, padding: 2 }}>
            <RotorPdf r={r} twoPlanes={two} />
          </View>
        </View>

        {/* Resultados */}
        <View style={s.section} wrap={false}>
          <Text style={s.sTitle}>Resultados do balanceamento</Text>
          <View style={[s.tr, s.th]}>
            <Text style={[s.td, { width: '28%' }]}>Medição</Text>
            {planes.map((p) => <Text key={p.name} style={[s.td, { width: `${72 / planes.length}%`, textAlign: 'right' }]}>{p.name}</Text>)}
          </View>
          {([
            ['Desbalanceamento inicial', 'inicial', 'g'],
            ['Ângulo inicial', 'ang_inicial', '°'],
            ['Desbalanceamento final', 'final', 'g'],
            ['Ângulo final', 'ang_final', '°'],
            ['Tolerância', 'tolerancia', 'g'],
          ] as const).map(([label, key, u], i) => (
            <View key={key} style={[s.tr, i % 2 ? { backgroundColor: '#f5f7f9' } : {}]}>
              <Text style={[s.td, { width: '28%' }]}>{label}{key === 'tolerancia' ? (manuals.length ? ' (automática / *manual)' : ' (automática)') : ''}</Text>
              {planes.map((p) => <Text key={p.name} style={[s.td, { width: `${72 / planes.length}%`, textAlign: 'right', fontFamily: 'Helvetica-Bold' }]}>{key === 'tolerancia' ? `${p.m.tolerancia_manual ? '*' : ''}${n(p.m.tolerancia, 3)}` : n(p.m[key])} {u}</Text>)}
            </View>
          ))}
          <View style={[s.tr]}>
            <Text style={[s.td, { width: '28%' }]}>Redução</Text>
            {planes.map((p) => { const v = reductionPct(p.m.inicial, p.m.final); return <Text key={p.name} style={[s.td, { width: `${72 / planes.length}%`, textAlign: 'right', fontFamily: 'Helvetica-Bold' }]}>{v == null ? '—' : `${n(v, 1)} %`}</Text>; })}
          </View>
          <View style={[s.tr]}>
            <Text style={[s.td, { width: '28%' }]}>Residual / tolerância</Text>
            {planes.map((p) => { const v = residualPctOfTolerance(p.m); return <Text key={p.name} style={[s.td, { width: `${72 / planes.length}%`, textAlign: 'right', fontFamily: 'Helvetica-Bold' }]}>{v == null ? '—' : `${n(v, 0)} %`}</Text>; })}
          </View>
          <View style={[s.tr]}>
            <Text style={[s.td, { width: '28%' }]}>Situação</Text>
            {planes.map((p) => { const st = planeStatus(p.m); return <Text key={p.name} style={[s.td, { width: `${72 / planes.length}%`, textAlign: 'right', fontFamily: 'Helvetica-Bold', color: statusColor(st) }]}>{statusText(st)}</Text>; })}
          </View>
        </View>

        <View style={s.section} wrap={false}>
          <BarsPdf planes={planes} />
          <Legend />
          <Text style={s.note}>Classificação automática (residual menor ou igual à tolerância adotada). Não substitui a aprovação do responsável técnico.</Text>
          {two && r.tol_regra !== 'manual' && !r.tol_homologada && (
            <Text style={[s.note, { color: '#92400e', fontFamily: 'Helvetica-Bold' }]}>Distribuição da tolerância entre P1 e P2: hipótese de teste pendente de homologação pela Equilíbrio Preditiva.</Text>
          )}
          {manuals.map((k) => (
            <Text key={k} style={s.note}>* Ajuste manual {k.toUpperCase()}: {n(r[k].tolerancia, 3)} g (calculado {n(r[k].tolerancia_calc, 3)} g). Justificativa: {r[k].justificativa} — {r[k].ajustado_por ?? ''}, {fmtDate(r[k].ajustado_em, true)}.</Text>
          ))}
        </View>

        {/* Conclusão */}
        <View style={s.section} wrap={false}>
          <Text style={s.sTitle}>Conclusão</Text>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 6 }}>
            <Text style={[s.badge, { backgroundColor: r.status === 'aprovado' ? '#ecfdf3' : r.status === 'reprovado' ? '#fef2f2' : '#e8ecf0', color: r.status === 'aprovado' ? OK : r.status === 'reprovado' ? BAD : INK }]}>
              {STATUS_LABEL[r.status].toUpperCase()}
            </Text>
            <Text style={{ color: statusColor(overall), fontFamily: 'Helvetica-Bold' }}>Resultado: {statusText(overall)}</Text>
          </View>
          {r.observacoes ? <View style={{ marginBottom: 5 }}><Text style={s.label}>Observações</Text><Text>{r.observacoes}</Text></View> : null}
          {r.recomendacoes ? <View style={{ marginBottom: 5 }}><Text style={s.label}>Recomendações</Text><Text>{r.recomendacoes}</Text></View> : null}
          <View style={{ flexDirection: 'row', gap: 24, marginTop: 28 }}>
            {[['Responsável pela execução', r.resp_execucao], ['Responsável técnico / conferência', r.resp_conferencia]].map(([k, v]) => (
              <View key={k} style={{ flex: 1 }}>
                <View style={{ borderTopWidth: 0.75, borderColor: INK, paddingTop: 4 }}>
                  <Text style={{ fontFamily: 'Helvetica-Bold' }}>{v || ' '}</Text>
                  <Text style={s.label}>{k}</Text>
                </View>
              </View>
            ))}
            <View style={{ width: 110 }}>
              <View style={{ borderTopWidth: 0.75, borderColor: INK, paddingTop: 4 }}>
                <Text style={{ fontFamily: 'Helvetica-Bold' }}>{r.data_aprovacao ? fmtDate(r.data_aprovacao) : ' '}</Text>
                <Text style={s.label}>Data de aprovação</Text>
              </View>
            </View>
          </View>
        </View>
      </Page>
    </Document>
  );
}
