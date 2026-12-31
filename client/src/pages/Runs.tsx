import { ArrowLeft, Bot, Check, FileUp, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMe } from '../App';
import { api, useLoad } from '../api';
import { useText } from '../text';
import { Button, cx, Dialog, Form, Input, linkStyle, Loaded, Notice, Page, Panel, Select, Tag, TextArea, useAction } from '../ui';
import { Steps } from './Cases';
import { meaning, useSimilar } from './NewBug';
import type { Person } from './steps';

type Counts = { total: number; passed: number; failed: number; blocked: number; skipped: number; untested: number };
type Row = Counts & { id: number; name: string; environment: string; source: string; status: string; created_at: string; release_name: string };
type Item = { id: number; case_id: number; number: number; area: string; title: string; before_start: string; steps: { action: string; expected: string }[]; assigned_to: number | null; assigned_name: string | null; done_name: string | null; done_at: string | null; result: string; note: string; bugs: { id: number; number: number; title: string }[] };
type Full = { id: number; key: string; name: string; environment: string; source: string; status: string; release_name: string; created_at: string; items: Item[] };

const colours: [keyof Counts, string][] = [['passed', 'bg-[#2f9e5f]'], ['failed', 'bg-[#c9382f]'], ['blocked', 'bg-[#e0922f]'], ['skipped', 'bg-[#9aa38a]'], ['untested', 'bg-[#dfe3d0]']];
/** One bar for the whole run, and the numbers in words below it. */
function Bar({ counts }: { counts: Counts }) {
  const { t, word } = useText();
  return (
    <div>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded" aria-hidden>{colours.map(([name, colour]) => counts[name] > 0 && <span key={name} className={cx(colour, 'transition-all duration-500')} style={{ flexGrow: counts[name] }} />)}</div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">{colours.map(([name, colour]) => counts[name] > 0 && <li key={name} className="flex items-center gap-1.5"><span className={cx('size-2.5 rounded-sm', colour)} aria-hidden />{word(name)} <span className="font-semibold">{t('{n}', { n: counts[name] })}</span></li>)}</ul>
    </div>
  );
}

export function Runs() {
  const { t, date } = useText();
  const { project, can } = useMe();
  const runs = useLoad<Row[]>(`/projects/${project.id}/runs`);
  const [open, setOpen] = useState<'new' | 'file' | null>(null);
  return (
    <Page title={t('Test runs')} intro={t('A test run is a list of tests for one release, shared between the testers.')}
      action={can('run:manage') && <><Button kind="soft" icon={FileUp} onClick={() => setOpen('file')}>{t('Bring in automated results')}</Button><Button icon={Plus} onClick={() => setOpen('new')}>{t('Start a test run')}</Button></>}>
      <Loaded from={runs} empty={t('No test run yet.')}>{(list) => <div className="space-y-3">{list.map((r) => (
        <Panel key={r.id}>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2><Link to={`/runs/${r.id}`} className="hover:underline">{r.name}</Link>{r.source === 'automatic' && <Bot size={17} className="ml-2 inline text-muted" aria-label={t('Automated')} />}</h2>
            <span className="text-sm text-muted">{t('Release {name}', { name: r.release_name })}, {r.environment && `${r.environment}, `}{date(r.created_at)} {r.status === 'open' && <Tag value="open" />}</span>
          </div>
          <Bar counts={r} />
        </Panel>
      ))}</div>}</Loaded>
      {open === 'new' && <NewRun onClose={() => setOpen(null)} />}
      {open === 'file' && <ResultFile onClose={() => setOpen(null)} onSaved={runs.reload} />}
    </Page>
  );
}

function NewRun({ onClose }: { onClose: () => void }) {
  const { t, word } = useText();
  const { project } = useMe();
  const go = useNavigate();
  const cases = useLoad<{ id: number; number: number; title: string; area: string; status: string; last_result: string | null }[]>(`/projects/${project.id}/cases`);
  const releases = useLoad<{ id: number; name: string; status: string }[]>(`/projects/${project.id}/releases`);
  const team = useLoad<Person[]>(`/projects/${project.id}/team`);
  const [form, setForm] = useState({ name: '', environment: '', releaseId: '' });
  const [caseIds, setCaseIds] = useState<number[]>([]);
  const [testerIds, setTesterIds] = useState<number[]>([]);
  const action = useAction();
  const ready = (cases.data ?? []).filter((c) => c.status === 'ready');
  const areas = [...new Set(ready.map((c) => c.area))];
  const flip = (list: number[], ids: number[], on: boolean) => (on ? [...new Set([...list, ...ids])] : list.filter((x) => !ids.includes(x)));
  const save = () => action.run(async () => {
    const { id } = await api.post(`/projects/${project.id}/runs`, { ...form, releaseId: Number(form.releaseId), caseIds, testerIds });
    onClose(); go(`/runs/${id}`);
  }, t('The testers are told now.'));
  return (
    <Dialog title={t('Start a test run')} onClose={onClose} wide>
      <Form onSubmit={save}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label={t('Name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={3} maxLength={100} autoFocus />
          <Select label={t('Release')} value={form.releaseId} onChange={(e) => setForm({ ...form, releaseId: e.target.value })} required><option value="">{t('Choose')}</option>{releases.data?.filter((r) => r.status === 'open').map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>
          <Input label={t('Browser and device')} value={form.environment} onChange={(e) => setForm({ ...form, environment: e.target.value })} maxLength={120} placeholder="Chrome, Windows 11" />
        </div>
        <fieldset><legend className="mb-1 text-sm font-semibold">{t('Who tests?')}</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{team.data?.filter((p) => ['tester', 'qa_lead'].includes(p.role)).map((p) => <label key={p.id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--link)]" checked={testerIds.includes(p.id)} onChange={(e) => setTesterIds(flip(testerIds, [p.id], e.target.checked))} />{p.full_name} <span className="text-muted">{word(p.role)}</span></label>)}</div></fieldset>
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">{t('Which tests? {n} chosen', { n: caseIds.length })}</legend>
          <div className="mb-2 flex flex-wrap gap-2">
            <Button kind="soft" onClick={() => setCaseIds(ready.map((c) => c.id))}>{t('All')}</Button>
            <Button kind="soft" onClick={() => setCaseIds(ready.filter((c) => c.last_result !== 'passed').map((c) => c.id))}>{t('Only failed or not tested')}</Button>
            <Button kind="soft" onClick={() => setCaseIds([])}>{t('None')}</Button>
          </div>
          <div className="max-h-72 space-y-3 overflow-y-auto rounded-lg border border-line p-3">{areas.map((area) => {
            const list = ready.filter((c) => c.area === area), all = list.every((c) => caseIds.includes(c.id));
            return <div key={area}><label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="size-4 accent-[var(--link)]" checked={all} onChange={(e) => setCaseIds(flip(caseIds, list.map((c) => c.id), e.target.checked))} />{area}</label>
              <div className="ml-6 mt-1 space-y-1">{list.map((c) => <label key={c.id} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-[var(--link)]" checked={caseIds.includes(c.id)} onChange={(e) => setCaseIds(flip(caseIds, [c.id], e.target.checked))} />{c.title}</label>)}</div></div>;
          })}</div>
        </fieldset>
        {action.notice}
        <Button type="submit" busy={action.busy} disabled={!caseIds.length || !testerIds.length}>{t('Start')}</Button>
      </Form>
    </Dialog>
  );
}

const sample = (key: string) => `<?xml version="1.0" encoding="UTF-8"?>
<testsuites><testsuite name="demo" tests="5">
  <testcase classname="login.spec" name="customer can log in" time="1.2"/>
  <testcase classname="transfer.spec" name="moves the money" time="2.8"/>
  <testcase classname="transfer.spec" name="same request twice" time="3.1"><failure message="Expected 1 transfer, but found 2"/></testcase>
  <testcase classname="demo.spec" name="${key}-T1 opens on a phone" time="0.9"/>
  <testcase classname="other.spec" name="something nobody linked" time="0.4"/>
</testsuite></testsuites>`;

function ResultFile({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useText();
  const { project } = useMe();
  const releases = useLoad<{ id: number; name: string; status: string }[]>(`/projects/${project.id}/releases`);
  const [form, setForm] = useState({ name: '', environment: '', releaseId: '' });
  const [file, setFile] = useState({ name: '', xml: '' });
  const [done, setDone] = useState<{ id: number; matched: number; failed: number; unknown: string[]; unknownCount: number } | null>(null);
  const action = useAction();
  const save = () => action.run(async () => { setDone(await api.post(`/projects/${project.id}/results`, { ...form, releaseId: Number(form.releaseId), xml: file.xml })); onSaved(); });
  return (
    <Dialog title={t('Bring in automated results')} onClose={onClose}>
      {done ? (
        <div className="space-y-4">
          <Notice tone={done.failed ? 'warn' : 'good'}>{t('Results saved: {n}. Failed: {failed}.', { n: done.matched, failed: done.failed })}</Notice>
          {done.unknownCount > 0 && <div className="text-sm"><p className="font-semibold">{t('Left out, because no test case has this name: {n}', { n: done.unknownCount })}</p><ul className="mt-1 list-disc pl-5 text-muted">{done.unknown.map((name) => <li key={name} className="break-words">{name}</li>)}</ul></div>}
          <Link to={`/runs/${done.id}`} className={linkStyle}>{t('Open the test run')}</Link>
        </div>
      ) : (
        <Form onSubmit={save}>
          <p className="text-muted">{t('Playwright, Vitest, pytest and JUnit can all save a JUnit XML file. A result finds its test case by the saved name, or by a number such as {code} in the test name.', { code: `${project.key}-T1` })}</p>
          <div>
            <label className="flex min-h-20 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#a9b096] p-4 text-center hover:bg-tint focus-within:outline-3 focus-within:outline-link">
              <span className="font-semibold">{file.name || t('Choose a file')}</span>
              <input type="file" accept=".xml,text/xml" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setFile({ name: f.name, xml: await f.text() }); }} />
            </label>
            <button type="button" className={cx(linkStyle, 'mt-2 text-sm')} onClick={() => { setFile({ name: 'sample.xml', xml: sample(project.key) }); if (!form.name) setForm({ ...form, name: t('Sample results') }); }}>{t('No file? Use a sample.')}</button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label={t('Name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={3} maxLength={100} />
            <Select label={t('Release')} value={form.releaseId} onChange={(e) => setForm({ ...form, releaseId: e.target.value })} required><option value="">{t('Choose')}</option>{releases.data?.filter((r) => r.status === 'open').map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>
          </div>
          {action.notice}
          <Button type="submit" busy={action.busy} disabled={!file.xml}>{t('Save results')}</Button>
        </Form>
      )}
    </Dialog>
  );
}

export function RunPage() {
  const { t, word, time } = useText();
  const { id } = useParams();
  const { user, can } = useMe();
  const [search, setSearch] = useSearchParams();
  const run = useLoad<Full>(`/runs/${id}`);
  const action = useAction();
  return (
    <Loaded from={run}>{(r) => {
      const mine = r.items.find((i) => i.assigned_to === user.id && i.result === 'untested');
      const item = r.items.find((i) => String(i.id) === search.get('test')) ?? mine ?? r.items[0];
      const counts = Object.fromEntries(['passed', 'failed', 'blocked', 'skipped', 'untested'].map((name) => [name, r.items.filter((i) => i.result === name).length])) as Counts;
      const canTest = r.status === 'open' && can('run:test') && (item.assigned_to === user.id || can('run:manage'));
      // After saving, go to the next test of the same person.
      const next = () => { const after = [...r.items.slice(r.items.indexOf(item) + 1), ...r.items].find((i) => i.id !== item.id && i.assigned_to === user.id && i.result === 'untested'); if (after) setSearch({ test: String(after.id) }, { replace: true }); run.reload(); };
      return (
        <Page title={<><Link to="/runs" className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-link hover:underline"><ArrowLeft size={16} aria-hidden />{t('Test runs')}</Link>{r.name}</>} intro={<>{t('Release {name}', { name: r.release_name })}{r.environment && `, ${r.environment}`} <Tag value={r.status} /></>}
          action={r.status === 'open' && can('run:manage') && <Button kind="soft" busy={action.busy} onClick={() => void action.run(() => api.post(`/runs/${r.id}/close`), t('The run is closed.')).then(run.reload)}>{t('Close the run')}</Button>}>
          {action.notice}
          <Bar counts={counts} />
          <div className="grid items-start gap-5 xl:grid-cols-[22rem_minmax(0,1fr)]">
            <Panel className="max-h-64 overflow-y-auto !p-2 xl:max-h-[70vh]">
              <ul>{r.items.map((i) => (
                <li key={i.id}><button type="button" aria-current={i.id === item.id || undefined} onClick={() => { setSearch({ test: String(i.id) }, { replace: true }); if (innerWidth < 1280) document.getElementById('test')?.scrollIntoView({ block: 'start' }); }} className={cx('flex w-full items-start justify-between gap-3 rounded-md px-3 py-2.5 text-left transition-colors duration-300', i.id === item.id ? 'bg-tint' : 'hover:bg-page')}>
                  <span className="min-w-0"><span className="block font-semibold leading-snug">{i.title}</span><span className="text-sm text-muted">{i.assigned_name ?? t('Test robot')}</span></span><Tag value={i.result} /></button></li>
              ))}</ul>
            </Panel>
            <div id="test" className="min-w-0 scroll-mt-20"><Panel key={item.id} className="calm">
              <h2 className="mb-4 text-xl"><span className="font-normal text-muted">{r.key}-T{item.number}</span> {item.title}</h2>
              <Steps before={item.before_start} steps={item.steps} />
              {item.result !== 'untested' && (
                <div className="mt-5 border-t border-line pt-4">
                  <p><Tag value={item.result} /> <span className="text-sm text-muted">{item.done_name ?? t('Test robot')}{item.done_at && `, ${time(item.done_at)}`}</span></p>
                  {item.note && <p className="mt-1">{item.note}</p>}
                  {item.bugs.map((b) => <p key={b.id} className="mt-1"><Link to={`/bugs/${b.id}`} className={linkStyle}>{r.key}-{b.number} {b.title}</Link></p>)}
                </div>
              )}
              {canTest ? <ResultForm key={`${item.id}${item.result}${item.done_at}`} item={item} projectKey={r.key} onSaved={next} />
                : r.status === 'open' && can('run:test') && <p className="mt-4 border-t border-line pt-4 text-muted">{t('This test belongs to {name}.', { name: item.assigned_name ?? word('tester') })}</p>}
            </Panel></div>
          </div>
        </Page>
      );
    }}</Loaded>
  );
}

function ResultForm({ item, projectKey, onSaved }: { item: Item; projectKey: string; onSaved: () => void }) {
  const { t, word } = useText();
  const [result, setResult] = useState('');
  const [note, setNote] = useState('');
  const [bug, setBug] = useState<string>(item.bugs.length ? 'no' : 'new'); // "new", "no", or the id of a bug that is already there
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState('high');
  const similar = useSimilar(`${title} ${title ? '' : item.title} ${note}`.slice(0, 190), result === 'failed' && note.length > 4);
  const action = useAction();
  const save = (value: string) => action.run(async () => {
    const extra = value !== 'failed' || bug === 'no' ? {} : bug === 'new' ? { bug: { title, severity } } : { sameAs: Number(bug) };
    return api.post<{ bug: { code: string } | null }>(`/run-items/${item.id}/result`, { result: value, note, ...extra });
  }, t('Saved: {result}.', { result: word(value) })).then((ok) => { if (ok) onSaved(); });
  const radio = (value: string, label: React.ReactNode) => <label key={value} className="flex items-start gap-2"><input type="radio" name="bug" className="mt-1 size-4 accent-[var(--link)]" checked={bug === value} onChange={() => setBug(value)} /><span>{label}</span></label>;
  return (
    <div className="mt-5 border-t border-line pt-4">
      <h3 className="mb-2 font-semibold">{item.result === 'untested' ? t('How did it go?') : t('Test it again?')}</h3>
      <div className="flex flex-wrap gap-2">
        <Button icon={Check} busy={action.busy} onClick={() => void save('passed')}>{t('It works')}</Button>
        {(['failed', 'blocked', 'skipped'] as const).map((r) => <Button key={r} kind={result === r ? 'danger' : 'soft'} onClick={() => setResult(r)}>{t(({ failed: 'It fails', blocked: 'I cannot test it', skipped: 'Skip it' })[r])}</Button>)}
      </div>
      {result && (
        <Form className="calm mt-4 max-w-2xl" onSubmit={() => void save(result)}>
          <TextArea label={result === 'failed' ? t('What happens instead?') : t('Why?')} value={note} onChange={setNote} required minLength={5} maxLength={1000} autoFocus />
          {result === 'failed' && (
            <fieldset className="space-y-2.5"><legend className="mb-1.5 text-sm font-semibold">{t('Report the bug too?')}</legend>
              {radio('new', t('Yes, make a new bug. The steps are copied for you.'))}
              {similar.map((s) => radio(String(s.id), <>{t('It is the same as')} <span className="font-semibold">{projectKey}-{s.number} {s.title}</span></>))}
              {radio('no', t('No, only save the result'))}
              {bug === 'new' && <div className="calm grid gap-3 sm:grid-cols-[minmax(0,1fr)_15rem] pt-1"><Input label={t('What is wrong?')} value={title} onChange={(e) => setTitle(e.target.value)} required minLength={5} maxLength={140} /><Select label={t('How bad is it?')} value={severity} onChange={(e) => setSeverity(e.target.value)}>{(['critical', 'high', 'medium', 'low'] as const).map((s) => <option key={s} value={s}>{word(s)}: {t(meaning[s])}</option>)}</Select></div>}
            </fieldset>
          )}
          <Button type="submit" busy={action.busy}>{t('Save result')}</Button>
        </Form>
      )}
      {action.notice && <div className="mt-3">{action.notice}</div>}
    </div>
  );
}
