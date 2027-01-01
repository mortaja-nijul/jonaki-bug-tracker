import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMe } from '../App';
import { api, useLoad } from '../api';
import { useText } from '../text';
import { Button, cx, Dialog, Form, Input, Loaded, Page, Panel, Select, Tag, useAction } from '../ui';

export type Release = { id: number; name: string; due_on: string; min_pass: number; status: string; decided_at: string | null; decided_name: string | null; decision_note: string };
/** The releases of the project, with the open one that comes next already chosen. */
export function useRelease() {
  const { project } = useMe();
  const releases = useLoad<Release[]>(`/projects/${project.id}/releases`);
  const [chosen, setChosen] = useState('');
  const open = releases.data?.filter((r) => r.status === 'open') ?? [];
  const release = releases.data?.find((r) => String(r.id) === chosen) ?? open.at(-1) ?? releases.data?.[0];
  return { releases, release, setChosen };
}
export function ReleaseChoice({ from }: { from: ReturnType<typeof useRelease> }) {
  const { t } = useText();
  return <Select label={t('Release')} value={from.release?.id ?? ''} onChange={(e) => from.setChosen(e.target.value)} className="w-32">{from.releases.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>;
}

type Need = { id: number; number: number; title: string; state: string; open_bugs: number; cases: { case_id: number; number: number; title: string; result: string }[] };
const squares: Record<string, string> = { passed: 'bg-good-tint text-good', failed: 'bg-bad-tint text-bad', blocked: 'bg-warn-tint text-warn' };

export function Coverage() {
  const { t, word } = useText();
  const { project, can } = useMe();
  const from = useRelease();
  const needs = useLoad<Need[]>(from.release ? `/projects/${project.id}/releases/${from.release.id}/coverage` : null);
  const [adding, setAdding] = useState(false);
  return (
    <Page title={t('Coverage')} intro={t('Which requirement is tested by which test, and how the last test went.')} action={<><ReleaseChoice from={from} />{can('need:write') && <Button icon={Plus} className="self-end" onClick={() => setAdding(true)}>{t('Add a requirement')}</Button>}</>}>
      <Panel>
        <Loaded from={from.release ? needs : from.releases as never} empty={t('No requirement yet.')}>{(list: Need[]) => from.release ? (
          <>
            <p className="mb-4 font-semibold">{t('{n} of {all} requirements pass all their tests.', { n: list.filter((n) => n.state === 'passing').length, all: list.length })}</p>
            <table className="stack-on-phone w-full text-sm">
              <thead><tr className="text-left text-muted">{['Requirement', 'State', 'Tests', 'Open bugs'].map((h) => <th key={h} scope="col" className="border-b border-line pb-2 pr-4 font-semibold last:pr-0 last:text-right">{t(h)}</th>)}</tr></thead>
              <tbody>{list.map((n) => (
                <tr key={n.id} className="border-b border-line align-top last:border-0">
                  <td className="py-3 pr-4"><span className="mr-1.5 text-muted">R{n.number}</span><span className="font-semibold">{n.title}</span></td><td data-head={t('State')} className="py-3 pr-4"><Tag value={n.state} /></td>
                  <td data-head={t('Tests')} className="py-3 pr-4"><ul className="flex flex-wrap gap-1.5">{n.cases.map((c) => <li key={c.case_id}><Link to={`/cases/${c.case_id}`} title={`${c.title}: ${word(c.result)}`} className={cx('block rounded px-2 py-1 font-semibold hover:underline', squares[c.result] ?? 'bg-[#e9ecdd] text-[#414a35]')}>T{c.number}<span className="sr-only"> {c.title}: {word(c.result)}</span></Link></li>)}</ul></td>
                  <td data-head={t('Open bugs')} className="py-3 text-right tabular-nums">{n.open_bugs ? t('{n}', { n: n.open_bugs }) : '–'}</td>
                </tr>
              ))}</tbody>
            </table>
            <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted">{t('Colours of the tests:')} <Tag value="passed" /><Tag value="failed" /><Tag value="blocked" /><Tag value="untested" /></p>
          </>
        ) : <p className="text-muted">{t('Add a release first.')}</p>}</Loaded>
      </Panel>
      {adding && <NewNeed onClose={() => setAdding(false)} onSaved={needs.reload} />}
    </Page>
  );
}
function NewNeed({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useText();
  const { project } = useMe();
  const [title, setTitle] = useState('');
  const action = useAction();
  return <Dialog title={t('Add a requirement')} onClose={onClose}><Form onSubmit={() => action.run(async () => { await api.post(`/projects/${project.id}/needs`, { title }); onSaved(); onClose(); }, t('Saved.'))}><Input label={t('What must the software do?')} value={title} onChange={(e) => setTitle(e.target.value)} required minLength={5} maxLength={140} autoFocus />{action.notice}<Button type="submit" busy={action.busy}>{t('Save')}</Button></Form></Dialog>;
}
