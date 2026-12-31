import { FileSpreadsheet, FileText } from 'lucide-react';
import { useState } from 'react';
import { useMe } from '../App';
import { useLoad } from '../api';
import { useText } from '../text';
import { download } from '../transport';
import { Button, Loaded, Page, Panel, Select, Table, useAction } from '../ui';

type Count = { name: string; n: number };
type Report = {
  totals: { open: number; found: number; closed: number; fixed: number; fix_days: number | null; came_back: number }; perDay: { day: string; found: number; closed: number; open: number }[];
  severity: Count[]; status: Count[]; areas: Count[]; runs: { name: string; release_name: string; total: number; passed: number; failed: number; other: number }[];
};

export function Reports() {
  const { t, word, digits } = useText();
  const { project } = useMe();
  const [days, setDays] = useState('30');
  const report = useLoad<Report>(`/projects/${project.id}/report?days=${days}`);
  const action = useAction();
  return (
    <Page title={t('Reports')} action={<>
      <Select label={t('Time')} hideLabel value={days} onChange={(e) => setDays(e.target.value)} className="w-full sm:w-40">{[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{t('Last {n} days', { n: d })}</option>)}</Select>
      <Button kind="soft" icon={FileSpreadsheet} busy={action.busy} onClick={() => void action.run(() => download(`/projects/${project.id}/bugs.csv`))}>{t('All bugs as CSV')}</Button>
      <Button icon={FileText} busy={action.busy} onClick={() => void action.run(() => download(`/projects/${project.id}/report.pdf?days=${days}`))}>{t('Report as PDF')}</Button></>}>
      {action.notice}
      <Loaded from={report}>{(r) => (
        <>
          <dl className="grid grid-cols-2 gap-y-4 rounded-lg border border-line bg-card py-4 md:grid-cols-5 md:divide-x md:divide-line">
            {([['Open now', r.totals.open], ['Found', r.totals.found], ['Closed', r.totals.closed], ['Days to fix a bug', r.totals.fix_days ?? '–'], ['Came back after a fix', r.totals.came_back]] as const).map(([name, value]) => <div key={name} className="flex flex-col-reverse px-5"><dt className="text-sm text-muted">{t(name)}</dt><dd className="text-3xl font-semibold tabular-nums">{digits(value)}</dd></div>)}
          </dl>
          <div className="grid items-start gap-5 xl:grid-cols-2">
            <Panel title={t('Open bugs on each day')}><DayChart rows={r.perDay} kind="open" /></Panel>
            <Panel title={t('Found and closed on each day')}><DayChart rows={r.perDay} kind="both" /></Panel>
            <Panel title={t('Open bugs by severity')}><Bars rows={r.severity.map((s) => ({ name: word(s.name), n: s.n }))} /></Panel>
            <Panel title={t('Where the bugs were found')}>{r.areas.length ? <Bars rows={r.areas} /> : <p className="text-muted">{t('Nothing found in this time.')}</p>}</Panel>
          </div>
          <Panel title={t('Latest test runs')}><Table rows={r.runs.map((x, id) => ({ ...x, id }))} columns={[
            { head: t('Name'), cell: (x) => <span className="font-semibold">{x.name}</span> }, { head: t('Release'), cell: (x) => x.release_name }, { head: t('Tests'), cell: (x) => digits(x.total), right: true },
            { head: word('passed'), cell: (x) => digits(x.passed), right: true }, { head: word('failed'), cell: (x) => digits(x.failed), right: true }, { head: t('Other'), cell: (x) => digits(x.other), right: true },
          ]} /></Panel>
        </>
      )}</Loaded>
    </Page>
  );
}

function Bars({ rows }: { rows: Count[] }) {
  const { digits } = useText();
  const most = Math.max(1, ...rows.map((r) => r.n));
  return <ul className="space-y-2.5">{rows.map((r) => <li key={r.name} className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 text-sm"><span className="truncate">{r.name}</span><span className="flex items-center gap-2"><span className="h-5 rounded-r bg-[#87921a] transition-all duration-500" style={{ width: `${(r.n / most) * 85}%` }} aria-hidden /><span className="font-semibold tabular-nums">{digits(r.n)}</span></span></li>)}</ul>;
}

const H = 190, left = 30, bottom = 24;
/** "open" draws one line. "both" draws two thin bars for each day. Point at a day to read its numbers. */
function DayChart({ rows, kind }: { rows: Report['perDay']; kind: 'open' | 'both' }) {
  const { t, digits, shortDate } = useText();
  const [at, setAt] = useState<number | null>(null);
  const W = innerWidth < 640 ? 320 : 560; // a smaller drawing on a phone keeps the words readable
  const top = Math.max(4, ...rows.map((r) => (kind === 'open' ? r.open : Math.max(r.found, r.closed))));
  const step = Math.ceil(top / 4), max = step * 4;
  const slot = (W - left - 6) / rows.length;
  const x = (i: number) => left + slot * (i + 0.5), y = (n: number) => H - bottom - (n / max) * (H - bottom - 10);
  const row = at === null ? rows[rows.length - 1] : rows[at];
  const every = Math.ceil(rows.length / (W < 400 ? 4 : 6));
  return (
    <figure>
      <figcaption className="mb-1 flex flex-wrap gap-x-4 text-sm"><span className="text-muted">{shortDate(row.day)}</span>
        {kind === 'open' ? <span><b className="font-semibold">{digits(row.open)}</b> {t('open')}</span> : <><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-ink" />{t('Found')} <b className="font-semibold">{digits(row.found)}</b></span><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[#aab51d]" />{t('Closed')} <b className="font-semibold">{digits(row.closed)}</b></span></>}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={kind === 'open' ? t('Open bugs on each day') : t('Found and closed on each day')} onPointerLeave={() => setAt(null)}
        onPointerMove={(e) => { const box = e.currentTarget.getBoundingClientRect(); const i = Math.floor((((e.clientX - box.left) / box.width) * W - left) / slot); setAt(i >= 0 && i < rows.length ? i : null); }}>
        {[0, 1, 2, 3, 4].map((n) => <g key={n}><line x1={left} x2={W} y1={y(n * step)} y2={y(n * step)} stroke="var(--line)" /><text x={left - 7} y={y(n * step) + 4} textAnchor="end" fontSize="12" fill="var(--muted)">{digits(n * step)}</text></g>)}
        {at !== null && <rect x={x(at) - slot / 2} y={6} width={slot} height={H - bottom - 6} fill="var(--tint)" />}
        {kind === 'open' ? <><path d={`M${rows.map((r, i) => `${x(i)} ${y(r.open)}`).join('L')}`} fill="none" stroke="#6d7712" strokeWidth="2.5" strokeLinejoin="round" /><circle cx={x(at ?? rows.length - 1)} cy={y(row.open)} r="5" fill="#6d7712" stroke="var(--card)" strokeWidth="2" /></>
          : rows.map((r, i) => { const w = Math.min(9, slot / 2 - 1); return <g key={r.day}><rect x={x(i) - w - 0.5} y={y(r.found)} width={w} height={y(0) - y(r.found)} rx="1.5" fill="var(--ink)" /><rect x={x(i) + 0.5} y={y(r.closed)} width={w} height={y(0) - y(r.closed)} rx="1.5" fill="#aab51d" /></g>; })}
        {rows.map((r, i) => i % every === 0 && <text key={r.day} x={x(i)} y={H - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">{shortDate(r.day)}</text>)}
      </svg>
    </figure>
  );
}
