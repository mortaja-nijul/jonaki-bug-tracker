import { X, type LucideIcon } from 'lucide-react';
import { createContext, useContext, useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import type { Load } from './api';
import { useText } from './text';

export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

const kinds = {
  main: 'bg-main text-ink hover:bg-main-hover',
  soft: 'border border-line bg-card hover:bg-tint',
  danger: 'bg-bad-tint text-bad hover:brightness-95',
};
export function Button({ kind = 'main', icon: Icon, busy, children, className, ...rest }: {
  kind?: keyof typeof kinds; icon?: LucideIcon; busy?: boolean; children: ReactNode; className?: string; type?: 'button' | 'submit'; disabled?: boolean; onClick?: () => void;
}) {
  return (
    <button type="button" {...rest} disabled={busy || rest.disabled}
      className={cx('inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors duration-300 disabled:opacity-60', kinds[kind], className)}>
      {Icon && <Icon size={17} aria-hidden />}{children}
    </button>
  );
}

const box = 'w-full min-h-10 rounded-lg border border-[#a9b096] bg-card px-3 py-2 text-ink placeholder:text-muted';
const labelStyle = 'mb-1 block text-sm font-semibold';
export function Input({ label, hint, className, ...rest }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className={labelStyle}>{label}</label>
      <input id={id} className={box} aria-describedby={hint ? `${id}-hint` : undefined} {...rest} />
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}
export function TextArea({ label, hint, value, onChange, className, ...rest }: { label: string; hint?: string; value: string; onChange: (v: string) => void } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'>) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className={labelStyle}>{label}</label>
      <textarea id={id} rows={3} className={box} value={value} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => onChange(e.target.value)} {...rest} />
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}
export function Select({ label, hideLabel, children, className, ...rest }: { label: string; hideLabel?: boolean; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : labelStyle}>{label}</label>
      <select id={id} className={box} {...rest}>{children}</select>
    </div>
  );
}

const tones = { good: 'bg-good-tint text-good', bad: 'bg-bad-tint text-bad', warn: 'bg-warn-tint text-warn', plain: 'bg-[#e9ecdd] text-[#414a35]', lime: 'bg-main text-ink' };
type Tone = keyof typeof tones;
const toneOf: Record<string, Tone> = {
  critical: 'bad', high: 'warn', new: 'lime', to_check: 'warn', done: 'good', passed: 'good', failed: 'bad', blocked: 'warn', ready: 'good', draft: 'warn',
  no_test: 'bad', failing: 'bad', not_run: 'warn', passing: 'good', open: 'warn', released: 'good',
};
/** A small coloured word. The colour is never the only sign: the word is always there. */
export function Tag({ value, children }: { value: string; children?: ReactNode }) {
  const { word } = useText();
  return <span className={cx('inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-semibold', tones[toneOf[value] ?? 'plain'])}>{children ?? word(value)}</span>;
}
export const Notice = ({ tone = 'plain', children }: { tone?: Tone; children: ReactNode }) => (
  <div role={tone === 'bad' ? 'alert' : undefined} className={cx('rounded-lg px-4 py-3 text-sm', tones[tone])}>{children}</div>
);
export const Panel = ({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx('rounded-lg border border-line bg-card p-4 sm:p-5', className)}>
    {title && <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2>{title}</h2>{action}</div>}
    {children}
  </section>
);

/** Shows "loading", an error, an empty message or the content. */
export function Loaded<T>({ from, empty, children }: { from: Load<T>; empty?: ReactNode; children: (data: T) => ReactNode }) {
  const { t, error } = useText();
  if (from.error) return <div className="space-y-3"><Notice tone="bad">{error(from.error)}</Notice><Button kind="soft" onClick={from.reload}>{t('Try again')}</Button></div>;
  if (from.data === undefined) return <p className="py-6 text-muted">{t('Loading…')}</p>;
  if (empty && Array.isArray(from.data) && !from.data.length) return <div className="py-4 text-muted">{empty}</div>;
  return <>{children(from.data)}</>;
}

export type Column<R> = { head: string; cell: (row: R) => ReactNode; right?: boolean };
export function Table<R extends { id?: number | string }>({ rows, columns }: { rows: R[]; columns: Column<R>[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="stack-on-phone w-full text-sm">
        <thead><tr>{columns.map((c, i) => <th key={i} scope="col" className={cx('border-b border-line px-2 pb-2 text-left font-semibold text-muted first:pl-0 last:pr-0', c.right && 'text-right')}>{c.head}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, n) => (
            <tr key={r.id ?? n} className="border-b border-line last:border-0">
              {columns.map((c, i) => <td key={i} data-head={c.head} className={cx('px-2 py-2.5 align-top first:pl-0 last:pr-0', c.right && 'text-right tabular-nums')}><div>{c.cell(r)}</div></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const { t } = useText();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} className={cx('calm max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl bg-card p-4 text-ink sm:p-6', wide ? 'w-[min(48rem,calc(100vw-2rem))]' : 'w-[min(32rem,calc(100vw-2rem))]')}>
      <div className="mb-4 flex items-start justify-between gap-4">
        <h2 className="text-xl">{title}</h2>
        <button type="button" onClick={() => ref.current?.close()} aria-label={t('Close')} className="rounded-lg p-1 hover:bg-tint"><X size={20} aria-hidden /></button>
      </div>
      {children}
    </dialog>
  );
}

const Toast = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(Toast);
export function ToastArea({ children }: { children: ReactNode }) {
  const [text, setText] = useState('');
  useEffect(() => { if (!text) return; const timer = setTimeout(() => setText(''), 5000); return () => clearTimeout(timer); }, [text]);
  return (
    <Toast value={setText}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
        {text && <div key={text} className="calm rounded-lg bg-night px-5 py-3 text-sm font-semibold text-moon">{text}</div>}
      </div>
    </Toast>
  );
}

/** Runs one action at a time, shows its error, and shows a short message when it worked. */
export function useAction() {
  const text = useText();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run<T>(work: () => Promise<T>, done?: string): Promise<T | undefined> {
    setBusy(true); setError('');
    try {
      const result = await work();
      if (done) toast(done);
      return result;
    } catch (e) { setError(text.error((e as Error).message)); } finally { setBusy(false); }
  }
  return { busy, error, run, notice: error ? <Notice tone="bad">{error}</Notice> : null };
}
/** A form that never reloads the page. */
export const Form = ({ onSubmit, children, className }: { onSubmit: () => void; children: ReactNode; className?: string }) => (
  <form className={cx('space-y-4', className)} onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>{children}</form>
);
export function Page({ title, intro, action, children }: { title: ReactNode; intro?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="calm space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0"><h1>{title}</h1>{intro && <div className="mt-1 max-w-2xl text-muted">{intro}</div>}</div>
        {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
      </header>
      {children}
    </div>
  );
}
export const linkStyle = 'font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';
