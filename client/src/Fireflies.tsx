import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useText } from './text';
import { cx } from './ui';

const size: Record<string, number> = { critical: 20, high: 15, medium: 11, low: 8 };
/** The same number always gives the same place, so a light never jumps when the page loads again. */
const place = (id: number, salt: number) => ((Math.sin(id * 12.9898 + salt * 78.233) * 43758.5453) % 1 + 1) % 1;

export const Light = ({ px, slow = 0 }: { px: number; slow?: number }) => (
  <span className="glow relative block rounded-full bg-main" style={{ width: px, height: px, animationDelay: `-${slow}s`, boxShadow: `0 0 0 ${px * 0.55}px rgb(211 222 43 / .16), 0 0 0 ${px * 1.2}px rgb(211 222 43 / .08)` }} />
);
export function Grass({ className }: { className?: string }) {
  // Blades of grass along the bottom. Every blade is a thin leaf shape.
  const blades = Array.from({ length: 90 }, (_, i) => {
    const x = i * 13.5, h = 18 + place(i, 3) * 44, lean = (place(i, 5) - 0.5) * 22;
    return `M${x} 80Q${x + lean * 0.3} ${80 - h * 0.6} ${x + lean} ${80 - h}Q${x + 5 + lean * 0.3} ${80 - h * 0.5} ${x + 6} 80Z`;
  }).join('');
  return <svg viewBox="0 0 1200 80" preserveAspectRatio="xMidYMax slice" aria-hidden className={cx('absolute inset-x-0 bottom-0 w-full', className)}><path d={blades} fill="#3f5227" /></svg>;
}

type Bug = { id: number; number: number; title: string; severity: string };
/** Jonaki means firefly. Each open bug is one light over the field, and a serious bug is a larger light. */
export function Field({ bugs, projectKey }: { bugs: Bug[]; projectKey: string }) {
  const { t } = useText();
  const go = useNavigate();
  const spread = (b: Bug, i: number) => (i + 0.2 + place(b.id, 1) * 0.6) / bugs.length;
  return (
    <section className="on-night relative h-72 overflow-hidden sm:h-48 rounded-lg bg-night text-moon" aria-label={t('Open bugs as fireflies')}>
      <Grass className="h-20" />
      <div className="absolute left-6 top-5 max-w-60">
        <p className="text-4xl font-semibold tabular-nums">{t('{n}', { n: bugs.length })}</p>
        <p className="font-semibold">{bugs.length === 1 ? t('open bug') : t('open bugs')}</p>
        <p className="mt-1 text-sm text-moon/80">{bugs.length ? t('Each light is one bug. A larger light is more serious.') : t('The field is dark. Nothing to fix.')}</p>
      </div>
      {bugs.map((b, i) => (
        <button key={b.id} type="button" onClick={() => go(`/bugs/${b.id}`)} title={`${projectKey}-${b.number} ${b.title}`} aria-label={`${projectKey}-${b.number} ${b.title}`}
          className="group absolute grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full left-(--px) top-(--py) sm:left-(--x) sm:top-(--y)"
          style={{ '--x': `${34 + spread(b, i) * 63}%`, '--y': `${18 + place(b.id, 2) * 58}%`, '--px': `${5 + spread(b, i) * 90}%`, '--py': `${56 + place(b.id, 2) * 32}%` } as CSSProperties}>
          <Light px={size[b.severity]} slow={place(b.id, 4) * 4.5} />
        </button>
      ))}
    </section>
  );
}
