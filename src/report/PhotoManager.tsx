import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Camera, ImagePlus, Loader2, RefreshCw, Star, Trash2, Upload } from 'lucide-react';
import { api } from '../data';
import type { Photo } from '../types';
import { compressImage } from '../lib/image';
import { uid } from '../lib/format';
import { Button, cx, useFeedback } from '../components/ui';

export const MAX_PHOTOS = 5;

function Thumb({ p }: { p: Photo }) {
  const [url, setUrl] = useState('');
  useEffect(() => { api.photoUrl(p).then(setUrl); }, [p]);
  return url ? <img src={url} alt={p.legenda} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-ink-300" /></div>;
}

export function PhotoManager({ reportId, photos, onChange, disabled }: { reportId: string; photos: Photo[]; onChange: (p: Photo[]) => void; disabled?: boolean }) {
  const { toast, confirm } = useFeedback();
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [busy, setBusy] = useState(0);
  const [drag, setDrag] = useState(false);

  const normalize = (list: Photo[]) => {
    const l = list.map((p, i) => ({ ...p, ordem: i }));
    if (l.length && !l.some((p) => p.principal)) l[0].principal = true;
    return l;
  };

  async function add(files: FileList | File[]) {
    const arr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    const room = MAX_PHOTOS - photos.length;
    if (!arr.length) return;
    if (room <= 0) return toast('error', `Limite de ${MAX_PHOTOS} fotografias por relatório.`);
    if (arr.length > room) toast('info', `Apenas ${room} foto(s) adicionada(s) — limite de ${MAX_PHOTOS}.`);
    setBusy((b) => b + Math.min(arr.length, room));
    const added: Photo[] = [];
    for (const f of arr.slice(0, room)) {
      try {
        const c = await compressImage(f);
        const id = uid();
        const path = await api.uploadPhoto(reportId, id, c.blob);
        added.push({ id, path, legenda: '', ordem: 0, principal: false, width: c.width, height: c.height });
      } catch (e) {
        toast('error', `Falha ao enviar ${f.name}: ${(e as Error).message}`);
      } finally {
        setBusy((b) => b - 1);
      }
    }
    onChange(normalize([...photos, ...added]));
  }

  async function replace(file: File) {
    if (!replacing) return;
    setBusy(1);
    try {
      const c = await compressImage(file);
      const id = uid();
      const path = await api.uploadPhoto(reportId, id, c.blob);
      onChange(photos.map((p) => (p.id === replacing ? { ...p, id, path, width: c.width, height: c.height } : p)));
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(0);
      setReplacing(null);
    }
  }

  const remove = async (p: Photo) => {
    if (!(await confirm({ title: 'Excluir fotografia', text: 'A fotografia será removida deste relatório.', confirm: 'Excluir', danger: true }))) return;
    onChange(normalize(photos.filter((x) => x.id !== p.id).map((x) => (p.principal ? { ...x, principal: false } : x))));
  };
  const move = (i: number, d: -1 | 1) => {
    const l = [...photos];
    const j = i + d;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    onChange(normalize(l));
  };
  const setMain = (id: string) => onChange(photos.map((p) => ({ ...p, principal: p.id === id })));
  const setCaption = (id: string, legenda: string) => onChange(photos.map((p) => (p.id === id ? { ...p, legenda } : p)));

  return (
    <div>
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { e.target.files && add(e.target.files); e.target.value = ''; }} />
      <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { e.target.files && add(e.target.files); e.target.value = ''; }} />
      <input ref={replaceRef} type="file" accept="image/*" className="hidden" onChange={(e) => { e.target.files?.[0] && replace(e.target.files[0]); e.target.value = ''; }} />

      {!disabled && photos.length < MAX_PHOTOS && (
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
          className={cx('mb-5 rounded-xl border-2 border-dashed p-6 text-center transition-colors', drag ? 'border-brand-500 bg-brand-50' : 'border-ink-200 bg-ink-50/50')}
        >
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <Button size="lg" icon={<Camera className="h-5 w-5" />} onClick={() => camRef.current?.click()}>Fotografar</Button>
            <Button size="lg" variant="secondary" icon={<ImagePlus className="h-5 w-5" />} onClick={() => fileRef.current?.click()}>Galeria / arquivo</Button>
          </div>
          <p className="mt-3 hidden text-sm text-ink-500 sm:block"><Upload className="mr-1 inline h-4 w-4" />ou arraste as imagens para cá</p>
          <p className="mt-1 text-xs text-ink-400">{photos.length}/{MAX_PHOTOS} fotografias · compressão automática para JPEG</p>
        </div>
      )}
      {busy > 0 && <p className="mb-3 flex items-center gap-2 text-sm text-ink-500"><Loader2 className="h-4 w-4 animate-spin text-brand-500" />Processando {busy} imagem(ns)…</p>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {photos.map((p, i) => (
          <div key={p.id} className={cx('overflow-hidden rounded-xl border bg-white', p.principal ? 'border-brand-500 ring-2 ring-brand-500/20' : 'border-ink-100')}>
            <div className="relative aspect-[4/3] bg-ink-100">
              <Thumb p={p} />
              {p.principal && <span className="absolute left-2 top-2 rounded-md bg-brand-500 px-2 py-0.5 text-[11px] font-semibold text-white">Principal</span>}
              <span className="num absolute right-2 top-2 rounded-md bg-ink-900/70 px-2 py-0.5 text-[11px] text-white">{i + 1}</span>
            </div>
            <div className="space-y-2 p-3">
              <input className="input h-10 text-sm" placeholder="Legenda" value={p.legenda} disabled={disabled} onChange={(e) => setCaption(p.id, e.target.value)} />
              {!disabled && (
                <div className="flex items-center justify-between">
                  <div className="flex">
                    <button className="rounded-md p-2 text-ink-500 hover:bg-ink-50 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Mover para cima"><ArrowUp className="h-4 w-4" /></button>
                    <button className="rounded-md p-2 text-ink-500 hover:bg-ink-50 disabled:opacity-30" disabled={i === photos.length - 1} onClick={() => move(i, 1)} aria-label="Mover para baixo"><ArrowDown className="h-4 w-4" /></button>
                  </div>
                  <div className="flex">
                    <button className={cx('rounded-md p-2 hover:bg-ink-50', p.principal ? 'text-brand-500' : 'text-ink-500')} onClick={() => setMain(p.id)} title="Definir como principal"><Star className="h-4 w-4" fill={p.principal ? 'currentColor' : 'none'} /></button>
                    <button className="rounded-md p-2 text-ink-500 hover:bg-ink-50" onClick={() => { setReplacing(p.id); replaceRef.current?.click(); }} title="Substituir"><RefreshCw className="h-4 w-4" /></button>
                    <button className="rounded-md p-2 text-bad-700 hover:bg-bad-50" onClick={() => remove(p)} title="Excluir"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
