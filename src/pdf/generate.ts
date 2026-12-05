import { createElement } from 'react';
import { pdf } from '@react-pdf/renderer';
import { api } from '../data';
import type { Report } from '../types';
import { slug } from '../lib/format';
import { toRasterDataUrl } from '../lib/image';
import { ReportDocument, type PdfAssets } from './ReportDocument';

export function pdfFileName(r: Report, clientName: string): string {
  return `Relatorio_${slug(clientName || 'Cliente')}_${slug(r.equipamento_ident || 'Equipamento')}_${slug(r.numero || 'rascunho')}${r.revisao ? `_rev${r.revisao}` : ''}.pdf`;
}

/**
 * Gera o PDF. Fotos são reamostradas para ~1400 px / JPEG 0,72,
 * mantendo nitidez de impressão e arquivo leve para WhatsApp.
 */
export async function generateReportPdf(reportId: string): Promise<{ blob: Blob; fileName: string; report: Report }> {
  const r = await api.getReport(reportId);
  if (!r) throw new Error('Relatório não encontrado.');
  const [client, settings] = await Promise.all([r.client_id ? api.getClient(r.client_id) : Promise.resolve(null), api.getSettings()]);

  const logoSrc = (await api.brandingUrl(settings.logo)) || '/logo.svg';
  const timbSrc = await api.brandingUrl(settings.timbrado);

  const assets: PdfAssets = {
    logo: await toRasterDataUrl(logoSrc, 900, 'image/png').catch(() => null),
    timbrado: timbSrc ? await toRasterDataUrl(timbSrc, 1754, 'image/jpeg', 0.8).catch(() => null) : null,
    photos: [],
  };
  for (const p of r.photos) {
    const url = await api.photoUrl(p);
    if (!url) continue;
    try {
      assets.photos.push({ src: await toRasterDataUrl(url, 1400, 'image/jpeg', 0.72), legenda: p.legenda, principal: p.principal, w: p.width, h: p.height });
    } catch {
      /* imagem indisponível — segue sem ela */
    }
  }

  const blob = await pdf(createElement(ReportDocument, { r, client, settings, assets }) as any).toBlob();
  return { blob, fileName: pdfFileName(r, client?.nome_fantasia || client?.razao_social || ''), report: r };
}
