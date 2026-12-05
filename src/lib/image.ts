/** Compressão de imagens no navegador (sem dependências). */

export interface Compressed {
  blob: Blob;
  width: number;
  height: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    img.src = src;
  });
}

/**
 * Redimensiona para no máximo `maxSide` px e grava JPEG.
 * 1920 px / 0,82 preserva legibilidade para impressão A4 (≈ 220 dpi em meia página).
 */
export async function compressImage(file: Blob, maxSide = 1920, quality = 0.82): Promise<Compressed> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error('Falha ao comprimir.'))), 'image/jpeg', quality),
    );
    return { blob, width: w, height: h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Converte qualquer imagem (inclusive SVG) em data URL PNG/JPEG para o PDF. */
export async function toRasterDataUrl(src: string, maxSide = 1400, type: 'image/png' | 'image/jpeg' = 'image/jpeg', quality = 0.78): Promise<string> {
  const img = await loadImage(src);
  const nw = img.naturalWidth || 1920;
  const nh = img.naturalHeight || 480;
  // SVG sem width/height carrega em tamanho padrão pequeno: rasteriza vetorial direto no tamanho final
  const isSvg = /\.svg($|\?)/i.test(src) || src.startsWith('data:image/svg');
  const scale = isSvg ? maxSide / Math.max(nw, nh) : Math.min(1, maxSide / Math.max(nw, nh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(nw * scale);
  canvas.height = Math.round(nh * scale);
  const ctx = canvas.getContext('2d')!;
  if (type === 'image/jpeg') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(type, quality);
}

export function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}
