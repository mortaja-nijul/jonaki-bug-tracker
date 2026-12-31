import { ImagePlus, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useLoad } from '../api';
import { useText } from '../text';
import { Button, Notice } from '../ui';

/** A box drawn on a picture. The numbers are percent, so it fits the picture at any size. */
export type Mark = { x: number; y: number; w: number; h: number };
export type NewPicture = { name: string; data: string; url: string; marks: Mark[] };

/** Makes a large picture smaller in the browser before it is sent. */
async function readPicture(file: File): Promise<NewPicture> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', 0.88);
  return { name: (file.name || 'screenshot').slice(0, 120), url, data: url.split(',')[1], marks: [] };
}

const Boxes = ({ marks }: { marks: Mark[] }) => <>{marks.map((m, i) => <span key={i} className="pointer-events-none absolute rounded-sm border-[3px] border-[#d92d20] outline-2 outline-white/80" style={{ left: `${m.x}%`, top: `${m.y}%`, width: `${m.w}%`, height: `${m.h}%` }} />)}</>;

function Drawing({ picture, onChange, onRemove }: { picture: NewPicture; onChange: (marks: Mark[]) => void; onRemove: () => void }) {
  const { t } = useText();
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
  const [now, setNow] = useState<Mark | null>(null);
  const at = (e: PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect(), keep = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 100) / 100;
    return { x: keep(((e.clientX - box.left) / box.width) * 100), y: keep(((e.clientY - box.top) / box.height) * 100) };
  };
  const box = (a: { x: number; y: number }, b: { x: number; y: number }): Mark => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
  return (
    <figure className="calm">
      <div className="relative cursor-crosshair touch-none select-none overflow-hidden rounded-lg border border-line"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setStart(at(e)); }} onPointerMove={(e) => start && setNow(box(start, at(e)))}
        onPointerUp={() => { if (now && now.w > 1 && now.h > 1 && picture.marks.length < 20) onChange([...picture.marks, now]); setStart(null); setNow(null); }}>
        <img src={picture.url} alt={picture.name} draggable={false} className="block w-full" /><Boxes marks={now ? [...picture.marks, now] : picture.marks} />
      </div>
      <figcaption className="mt-1.5 flex items-center gap-2 text-sm text-muted"><span className="mr-auto min-w-0 truncate">{t('Drag over the picture to mark the place.')}</span>
        {picture.marks.length > 0 && <button type="button" onClick={() => onChange(picture.marks.slice(0, -1))} className="inline-flex min-h-9 items-center gap-1 rounded px-2 font-semibold text-link hover:bg-tint"><Undo2 size={15} aria-hidden />{t('Undo mark')}</button>}
        <button type="button" onClick={onRemove} className="inline-flex min-h-9 items-center gap-1 rounded px-2 font-semibold text-link hover:bg-tint"><Trash2 size={15} aria-hidden />{t('Remove')}</button></figcaption>
    </figure>
  );
}

export function PicturePicker({ pictures, onChange, max = 6 }: { pictures: NewPicture[]; onChange: (p: NewPicture[]) => void; max?: number }) {
  const { t } = useText();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState('');
  async function add(files: File[]) {
    setProblem('');
    try {
      const read = await Promise.all(files.filter((f) => f.type.startsWith('image/')).slice(0, max - pictures.length).map(readPicture));
      if (read.length) onChange([...pictures, ...read]);
    } catch { setProblem(t('This picture could not be read. Use a PNG, JPG or WebP picture.')); }
  }
  // Ctrl + V works anywhere on the form: take a screenshot, paste it, done.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const files = [...(e.clipboardData?.files ?? [])]; if (files.length) { e.preventDefault(); void add(files); } };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  });
  return (
    <div className="space-y-3">
      {pictures.map((p, i) => <Drawing key={i} picture={p} onChange={(marks) => onChange(pictures.map((x, n) => (n === i ? { ...x, marks } : x)))} onRemove={() => onChange(pictures.filter((_, n) => n !== i))} />)}
      {problem && <Notice tone="bad">{problem}</Notice>}
      {pictures.length < max && <div className="flex flex-wrap items-center gap-3"><Button kind="soft" icon={ImagePlus} onClick={() => input.current?.click()}>{t('Add a screenshot')}</Button><span className="text-sm text-muted">{t('Or paste one with Ctrl + V.')}</span></div>}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} />
    </div>
  );
}

/** Shows a saved picture with its marks. */
export function Picture({ id, name, marks }: { id: number; name: string; marks: Mark[] }) {
  const { t, error } = useText();
  const picture = useLoad<{ type: string; data: string }>(`/pictures/${id}`);
  if (picture.error) return <Notice tone="bad">{error(picture.error)}</Notice>;
  if (!picture.data) return <p className="text-sm text-muted">{t('Loading…')}</p>;
  return <div className="calm relative overflow-hidden rounded-lg border border-line"><img src={`data:${picture.data.type};base64,${picture.data.data}`} alt={name} className="block w-full" /><Boxes marks={marks} /></div>;
}
