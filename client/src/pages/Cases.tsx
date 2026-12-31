import { ArrowLeft, Bot, Pencil, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMe } from '../App';
import { api, useLoad } from '../api';
import { useText } from '../text';
import { Button, Dialog, Form, Input, linkStyle, Loaded, Page, Panel, Select, Table, Tag, TextArea, useAction } from '../ui';

type Row = { id: number; number: number; title: string; area: string; priority: string; status: string; automated: boolean; steps: number; last_result: string | null };
type Need = { id: number; number: number; title: string };
type Full = {
  id: number; key: string; number: number; title: string; area: string; priority: string; status: string; before_start: string; steps: { action: string; expected: string }[]; automation_key: string | null; version: number; author: string;
  needs: Need[]; results: { id: number; run_id: number; result: string; note: string; done_at: string; run_name: string; source: string; full_name: string | null }[];
};

export function Cases() {
  const { t, word } = useText();
  const { project, can } = useMe();
  const cases = useLoad<Row[]>(`/projects/${project.id}/cases`);
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [adding, setAdding] = useState(false);
  const shown = (cases.data ?? []).filter((c) => (!status ? c.status !== 'retired' : c.status === status) && `${project.key}-T${c.number} ${c.title} ${c.area}`.toLowerCase().includes(text.toLowerCase()));
  return (
    <Page title={t('Test cases')} intro={t('A tester writes a test case, and the QA lead approves it. Only ready ones are used in a test run.')} action={can('case:write') && <Button icon={Plus} onClick={() => setAdding(true)}>{t('Write a test case')}</Button>}>
      <div className="flex flex-wrap items-end gap-3">
        <Input label={t('Search')} type="search" value={text} onChange={(e) => setText(e.target.value)} className="w-64" />
        <Select label={t('Status')} value={status} onChange={(e) => setStatus(e.target.value)} className="w-40"><option value="">{t('In use')}</option>{['draft', 'ready', 'retired'].map((s) => <option key={s} value={s}>{word(s)}</option>)}</Select>
      </div>
      <Panel>
        <Loaded from={cases}>{() => shown.length ? <Table rows={shown} columns={[
          { head: t('Number'), cell: (c) => <span className="whitespace-nowrap text-muted">{project.key}-T{c.number}</span> },
          { head: t('Title'), cell: (c) => <><Link to={`/cases/${c.id}`} className="font-semibold hover:underline">{c.title}</Link>{c.automated && <Bot size={16} className="ml-2 inline text-muted" aria-label={t('Automated')} />}</> },
          { head: t('Part of the app'), cell: (c) => c.area }, { head: t('Priority'), cell: (c) => word(c.priority) }, { head: t('Status'), cell: (c) => <Tag value={c.status} /> },
          { head: t('Last result'), cell: (c) => <Tag value={c.last_result ?? 'untested'} /> },
        ]} /> : <p className="text-muted">{t('No test case fits this search.')}</p>}</Loaded>
      </Panel>
      {adding && <CaseForm onClose={() => setAdding(false)} onSaved={cases.reload} />}
    </Page>
  );
}

export function CasePage() {
  const { t, word, time } = useText();
  const { id } = useParams();
  const go = useNavigate();
  const { can } = useMe();
  const found = useLoad<Full>(`/cases/${id}`);
  const [editing, setEditing] = useState(false);
  const action = useAction();
  const set = (status: string, done: string) => void action.run(() => api.post(`/cases/${id}/status`, { status }), done).then(found.reload);
  return (
    <Loaded from={found}>{(c) => (
      <Page title={<><button type="button" onClick={() => go(-1)} className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-link hover:underline"><ArrowLeft size={16} aria-hidden />{t('Back')}</button><span className="font-normal text-muted">{c.key}-T{c.number}</span> {c.title}</>}>
        <div className="flex flex-wrap items-center gap-2.5">
          <Tag value={c.status} />
          {can('case:approve') && c.status !== 'ready' && <Button busy={action.busy} onClick={() => set('ready', t('Approved. It can be used now.'))}>{t('Approve')}</Button>}
          {can('case:approve') && c.status === 'ready' && <Button kind="soft" busy={action.busy} onClick={() => set('retired', t('Retired. Old results stay.'))}>{t('Retire')}</Button>}
          {can('case:write') && <Button kind="soft" icon={Pencil} onClick={() => setEditing(true)}>{t('Change')}</Button>}
        </div>
        {action.notice}
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
          <Panel><Steps before={c.before_start} steps={c.steps} /></Panel>
          <div className="space-y-5">
            <Panel><dl className="-my-2 divide-y divide-line text-sm">{([['Part of the app', c.area], ['Priority', word(c.priority)], ['Written by', c.author], ...(c.automation_key ? [['Automated test', c.automation_key]] : [])] as [string, string][]).map(([name, value]) => <div key={name} className="flex justify-between gap-4 py-2"><dt className="text-muted">{t(name)}</dt><dd className="min-w-0 break-words text-right font-semibold">{value}</dd></div>)}</dl></Panel>
            <Panel title={t('Requirements')}>{c.needs.length ? <ul className="space-y-2 text-sm">{c.needs.map((n) => <li key={n.id}><span className="text-muted">R{n.number}</span> {n.title}</li>)}</ul> : <p className="text-sm text-muted">{t('Not linked to a requirement.')}</p>}</Panel>
            <Panel title={t('Results')}>{c.results.length ? <ul className="space-y-3 text-sm">{c.results.map((r) => <li key={r.id}><div className="flex items-baseline justify-between gap-2"><Link to={`/runs/${r.run_id}`} className={linkStyle}>{r.run_name}</Link><Tag value={r.result} /></div><div className="text-muted">{r.full_name && r.source === 'manual' ? r.full_name : t('Test robot')}, {time(r.done_at)}</div>{r.note && <p>{r.note}</p>}</li>)}</ul> : <p className="text-sm text-muted">{t('Not tested yet.')}</p>}</Panel>
          </div>
        </div>
        {editing && <CaseForm old={c} onClose={() => setEditing(false)} onSaved={found.reload} />}
      </Page>
    )}</Loaded>
  );
}

export function Steps({ before, steps }: { before: string; steps: { action: string; expected: string }[] }) {
  const { t } = useText();
  return (
    <div className="space-y-4">
      {before && <div><h2 className="mb-1">{t('Before you start')}</h2><p className="whitespace-pre-line">{before}</p></div>}
      <table className="w-full">
        <thead><tr className="text-left text-sm text-muted"><th scope="col" className="w-8 border-b border-line pb-2 font-semibold"><span className="sr-only">{t('Step')}</span></th><th scope="col" className="border-b border-line pb-2 pr-4 font-semibold">{t('Do this')}</th><th scope="col" className="border-b border-line pb-2 font-semibold">{t('Then you should see')}</th></tr></thead>
        <tbody>{steps.map((s, i) => <tr key={i} className="border-b border-line align-top last:border-0"><td className="py-2.5 text-muted">{t('{n}', { n: i + 1 })}</td><td className="py-2.5 pr-4">{s.action}</td><td className="py-2.5">{s.expected || '–'}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function CaseForm({ old, onClose, onSaved }: { old?: Full; onClose: () => void; onSaved: () => void }) {
  const { t, word } = useText();
  const { project, can } = useMe();
  const needs = useLoad<Need[]>(`/projects/${project.id}/needs`);
  const [form, setForm] = useState({ title: old?.title ?? '', area: old?.area ?? '', priority: old?.priority ?? 'medium', beforeStart: old?.before_start ?? '', automationKey: old?.automation_key ?? '' });
  const [steps, setSteps] = useState(old?.steps ?? [{ action: '', expected: '' }]);
  const [needIds, setNeedIds] = useState(old?.needs.map((n) => n.id) ?? []);
  const action = useAction();
  const set = (name: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [name]: e.target.value });
  const save = () => action.run(async () => {
    const body = { ...form, steps, needIds };
    if (old) await api.patch(`/cases/${old.id}`, { ...body, version: old.version }); else await api.post(`/projects/${project.id}/cases`, body);
    onSaved(); onClose();
  }, can('case:approve') ? t('Saved.') : t('Saved. The QA lead looks at it next.'));
  const setStep = (i: number, name: 'action' | 'expected', value: string) => setSteps(steps.map((s, n) => (n === i ? { ...s, [name]: value } : s)));
  return (
    <Dialog title={old ? t('Change the test case') : t('Write a test case')} onClose={onClose} wide>
      <Form onSubmit={save}>
        <Input label={t('What does it test?')} value={form.title} onChange={set('title')} required minLength={5} maxLength={140} autoFocus />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t('Part of the app')} value={form.area} onChange={set('area')} required minLength={2} maxLength={60} />
          <Select label={t('Priority')} value={form.priority} onChange={set('priority')}>{['high', 'medium', 'low'].map((p) => <option key={p} value={p}>{word(p)}</option>)}</Select>
          <TextArea label={t('Before you start')} value={form.beforeStart} onChange={(v) => setForm({ ...form, beforeStart: v })} rows={2} className="sm:col-span-2" />
        </div>
        <fieldset><legend className="mb-1 text-sm font-semibold">{t('Steps')}</legend>
          <ol className="space-y-2">{steps.map((s, i) => (
            <li key={i} className="flex items-start gap-2"><span className="w-5 pt-2.5 text-muted">{t('{n}', { n: i + 1 })}</span>
              <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row">{(['action', 'expected'] as const).map((name) => <textarea key={name} rows={2} value={s[name]} required={name === 'action'} maxLength={500} aria-label={`${name === 'action' ? t('Do this') : t('Then you should see')} ${i + 1}`} placeholder={name === 'action' ? t('Do this') : t('Then you should see')} onChange={(e) => setStep(i, name, e.target.value)} className="min-w-0 flex-1 rounded-lg border border-[#a9b096] bg-card px-3 py-2 placeholder:text-muted" />)}</div>
              <button type="button" disabled={steps.length === 1} onClick={() => setSteps(steps.filter((_, n) => n !== i))} aria-label={t('Remove step {n}', { n: i + 1 })} className="rounded p-2 hover:bg-tint disabled:opacity-30"><X size={17} aria-hidden /></button></li>
          ))}</ol>
          <Button kind="soft" icon={Plus} className="mt-2" onClick={() => setSteps([...steps, { action: '', expected: '' }])}>{t('Add a step')}</Button>
        </fieldset>
        {!!needs.data?.length && <fieldset><legend className="mb-1 text-sm font-semibold">{t('Which requirements does it test?')}</legend><div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-line p-3">{needs.data.map((n) => <label key={n.id} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-[var(--link)]" checked={needIds.includes(n.id)} onChange={(e) => setNeedIds(e.target.checked ? [...needIds, n.id] : needIds.filter((x) => x !== n.id))} /><span><span className="text-muted">R{n.number}</span> {n.title}</span></label>)}</div></fieldset>}
        <Input label={t('Name of the automated test, if there is one')} hint={t('Results with this name are saved here by themselves.')} value={form.automationKey} onChange={set('automationKey')} maxLength={300} />
        {action.notice}
        <Button type="submit" busy={action.busy}>{t('Save')}</Button>
      </Form>
    </Dialog>
  );
}
