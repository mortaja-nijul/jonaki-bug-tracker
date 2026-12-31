import { ArrowLeft, ImagePlus, Pencil, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMe } from '../App';
import { api, useLoad } from '../api';
import { useText } from '../text';
import { Button, Dialog, Form, Input, linkStyle, Loaded, Notice, Page, Panel, Select, Tag, TextArea, useAction } from '../ui';
import type { Bug } from './Bugs';
import { useSentence, type Line } from './history';
import { meaning } from './NewBug';
import { Picture, PicturePicker, type Mark, type NewPicture } from './Pictures';
import { needsAnswer, StepDialog, stepName, type Person, type Step } from './steps';

type Full = Bug & {
  key: string; steps: string; expected: string; actual: string; environment: string; duplicate_of: number | null; duplicate_title: string | null; can_edit: boolean;
  comments: { id: number; body: string; for_client: boolean; created_at: string; full_name: string; role: string }[]; pictures: { id: number; name: string; marks: Mark[]; added_by: number }[];
  tests: { id: number; run_id: number; case_id: number; number: number; title: string; result: string; run_name: string }[]; history: Line[];
};

export function BugPage() {
  const { t, word, time, date } = useText();
  const { id } = useParams();
  const go = useNavigate();
  const { user, can } = useMe();
  const team = can('team:see'), lead = can('bug:sort');
  const bug = useLoad<Full>(`/bugs/${id}`);
  const [step, setStep] = useState<Step | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const action = useAction();
  const sentence = useSentence();

  const take = (b: Full, s: Step) => needsAnswer(b.status, s) ? setStep(s)
    : void action.run(() => api.post(`/bugs/${b.id}/move`, { ...s, note: '', version: b.version }), t('{bug} moved to "{status}".', { bug: `${b.key}-${b.number}`, status: word(s.to) })).then(bug.reload);
  const fact = (name: string, value: ReactNode) => <div className="flex justify-between gap-4 py-2"><dt className="text-muted">{name}</dt><dd className="text-right font-semibold">{value}</dd></div>;
  const text = (title: string, body: string) => body && <div><h2 className="mb-1">{title}</h2><p className="whitespace-pre-line">{body}</p></div>;

  return (
    <Loaded from={bug}>{(b) => (
      <Page title={<><button type="button" onClick={() => go(-1)} className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-link hover:underline"><ArrowLeft size={16} aria-hidden />{t('Back')}</button><span className="font-normal text-muted">{b.key}-{b.number}</span> {b.title}</>}>
        <div className="flex flex-wrap items-center gap-2.5">
          <Tag value={b.status}>{b.resolution ? word(b.resolution) : word(b.status)}</Tag><Tag value={b.severity} />
          {b.steps_open.map((s, i) => <Button key={`${s.to}${s.resolution}`} kind={i === 0 ? 'main' : 'soft'} busy={action.busy} onClick={() => take(b, s)}>{t(stepName(b.status, s))}</Button>)}
          {b.can_edit && <Button kind="soft" icon={Pencil} onClick={() => setEditing(true)}>{t('Change')}</Button>}
        </div>
        {action.notice}
        {b.duplicate_of && <Notice>{t('The same bug was reported before:')} <Link to={`/bugs/${b.duplicate_of}`} className={linkStyle}>{b.duplicate_title}</Link></Notice>}
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="space-y-5">
            <Panel className="space-y-4">
              {text(t('How can we see it?'), b.steps)}
              {(b.expected || b.actual) && <div className="grid gap-4 sm:grid-cols-2">{text(t('What should happen?'), b.expected)}{text(t('What happens instead?'), b.actual)}</div>}
              {!b.steps && !b.expected && !b.actual && <p className="text-muted">{t('No details yet.')}</p>}
            </Panel>
            <Panel title={t('Screenshots')} action={b.pictures.length < 6 && <Button kind="soft" icon={ImagePlus} onClick={() => setAdding(true)}>{t('Add a screenshot')}</Button>}>
              {b.pictures.length ? <div className="grid gap-4 sm:grid-cols-2">{b.pictures.map((p) => (
                <figure key={p.id}><Picture {...p} /><figcaption className="mt-1 flex items-center justify-between gap-2 text-sm text-muted"><span className="truncate">{p.name}</span>
                  {(p.added_by === user.id || lead) && <button type="button" aria-label={t('Remove {name}', { name: p.name })} className="rounded p-2 hover:bg-tint" onClick={() => void action.run(() => api.remove(`/pictures/${p.id}`), t('Removed.')).then(bug.reload)}><Trash2 size={16} aria-hidden /></button>}</figcaption></figure>
              ))}</div> : <p className="text-muted">{t('No screenshot yet.')}</p>}
            </Panel>
            <Panel title={t('Comments')}>
              {b.comments.length > 0 && <ul className="mb-5 space-y-4">{b.comments.map((c) => (
                <li key={c.id}><p className="text-sm text-muted"><span className="font-semibold text-ink">{c.full_name}</span> {word(c.role)}, {time(c.created_at)} {team && c.for_client && <Tag value="shared">{t('The client sees this')}</Tag>}</p><p className="whitespace-pre-line">{c.body}</p></li>
              ))}</ul>}
              <NewComment bugId={b.id} team={team} onSaved={bug.reload} />
            </Panel>
          </div>
          <div className="space-y-5">
            <Panel>
              <dl className="-my-2 divide-y divide-line text-sm">
                {team && fact(t('Developer'), b.assigned_name ?? t('Nobody yet'))}
                {team && fact(t('Priority'), word(b.priority))}
                {team && fact(t('Release'), b.release_name ?? t('Not sure'))}
                {b.area && fact(t('Part of the app'), b.area)}
                {b.environment && fact(t('Browser and device'), b.environment)}
                {fact(t('Reported by'), b.reported_name)}{fact(t('Reported'), date(b.created_at))}
                {team && b.reopened > 0 && fact(t('Times it came back'), t('{n}', { n: b.reopened }))}
              </dl>
            </Panel>
            {b.tests.length > 0 && <Panel title={t('Failed tests')}><ul className="space-y-3 text-sm">{b.tests.map((x) => <li key={x.id}><Link to={`/runs/${x.run_id}?test=${x.id}`} className={linkStyle}>{b.key}-T{x.number} {x.title}</Link><div className="text-muted">{x.run_name}</div></li>)}</ul></Panel>}
            {team && <Panel title={t('History')}><ol className="space-y-3 text-sm">{b.history.map((h) => (
              <li key={h.id}><span className="font-semibold">{h.full_name ?? t('Test robot')}</span> {sentence(h)}{h.data.note && <p className="mt-0.5 border-l-2 border-main pl-2.5">{h.data.note}</p>}<div className="text-muted">{time(h.created_at)}</div></li>
            ))}</ol></Panel>}
          </div>
        </div>
        {step && <StepDialog bug={b} step={step} onClose={() => setStep(null)} onDone={bug.reload} />}
        {editing && <EditBug bug={b} lead={lead} onClose={() => setEditing(false)} onSaved={bug.reload} />}
        {adding && <AddPictures bugId={b.id} room={6 - b.pictures.length} onClose={() => setAdding(false)} onSaved={bug.reload} />}
      </Page>
    )}</Loaded>
  );
}

function NewComment({ bugId, team, onSaved }: { bugId: number; team: boolean; onSaved: () => void }) {
  const { t } = useText();
  const [body, setBody] = useState('');
  const [forClient, setForClient] = useState(false);
  const action = useAction();
  return (
    <Form onSubmit={() => action.run(async () => { await api.post(`/bugs/${bugId}/comments`, { body, forClient }); setBody(''); setForClient(false); onSaved(); })}>
      <TextArea label={t('Write a comment')} value={body} onChange={setBody} required maxLength={2000} />
      {team && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={forClient} onChange={(e) => setForClient(e.target.checked)} className="size-4 accent-[var(--link)]" />{t('The client may read this')}</label>}
      {action.notice}
      <Button type="submit" kind="soft" busy={action.busy}>{t('Send')}</Button>
    </Form>
  );
}

function AddPictures({ bugId, room, onClose, onSaved }: { bugId: number; room: number; onClose: () => void; onSaved: () => void }) {
  const { t } = useText();
  const [pictures, setPictures] = useState<NewPicture[]>([]);
  const action = useAction();
  const save = () => action.run(async () => {
    for (const { name, data, marks } of pictures) await api.post(`/bugs/${bugId}/pictures`, { name, data, marks });
    onSaved(); onClose();
  }, t('Saved. Thank you.'));
  return <Dialog title={t('Add a screenshot')} onClose={onClose} wide><Form onSubmit={save}><PicturePicker pictures={pictures} onChange={setPictures} max={room} />{action.notice}{pictures.length > 0 && <Button type="submit" busy={action.busy}>{t('Save')}</Button>}</Form></Dialog>;
}

function EditBug({ bug, lead, onClose, onSaved }: { bug: Full; lead: boolean; onClose: () => void; onSaved: () => void }) {
  const { t, word } = useText();
  const { project } = useMe();
  const team = useLoad<Person[]>(lead ? `/projects/${project.id}/team` : null);
  const releases = useLoad<{ id: number; name: string }[]>(lead ? `/projects/${project.id}/releases` : null);
  const [form, setForm] = useState({ title: bug.title, steps: bug.steps, expected: bug.expected, actual: bug.actual, environment: bug.environment, area: bug.area, severity: bug.severity, priority: bug.priority, assignedTo: String(bug.assigned_to ?? ''), releaseId: String(bug.release_id ?? '') });
  const action = useAction();
  const set = (name: keyof typeof form) => (e: string | { target: { value: string } }) => setForm({ ...form, [name]: typeof e === 'string' ? e : e.target.value });
  const save = () => action.run(async () => {
    const { priority, assignedTo, releaseId, ...words } = form;
    await api.patch(`/bugs/${bug.id}`, { ...words, ...(lead ? { priority, assignedTo: assignedTo ? Number(assignedTo) : null, releaseId: releaseId ? Number(releaseId) : null } : {}), version: bug.version });
    onSaved(); onClose();
  }, t('Saved.'));
  return (
    <Dialog title={t('Change {bug}', { bug: `${bug.key}-${bug.number}` })} onClose={onClose} wide>
      <Form onSubmit={save}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t('What is wrong?')} value={form.title} onChange={set('title')} required minLength={5} maxLength={140} className="sm:col-span-2" />
          {lead && <>
            <Select label={t('Developer')} value={form.assignedTo} onChange={set('assignedTo')} disabled={!team.data}><option value="">{t('Nobody yet')}</option>{team.data?.filter((p) => p.role === 'developer').map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</Select>
            <Select label={t('Priority')} value={form.priority} onChange={set('priority')}>{['high', 'medium', 'low'].map((p) => <option key={p} value={p}>{word(p)}</option>)}</Select>
            <Select label={t('Release')} value={form.releaseId} onChange={set('releaseId')} disabled={!releases.data}><option value="">{t('Not sure')}</option>{releases.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>
          </>}
          <Select label={t('How bad is it?')} value={form.severity} onChange={set('severity')} className={lead ? '' : 'sm:col-span-2'}>{(['critical', 'high', 'medium', 'low'] as const).map((s) => <option key={s} value={s}>{word(s)}: {t(meaning[s])}</option>)}</Select>
          <TextArea label={t('How can we see it?')} value={form.steps} onChange={set('steps')} rows={5} className="sm:col-span-2" />
          <TextArea label={t('What should happen?')} value={form.expected} onChange={set('expected')} /><TextArea label={t('What happens instead?')} value={form.actual} onChange={set('actual')} />
          <Input label={t('Part of the app')} value={form.area} onChange={set('area')} maxLength={60} /><Input label={t('Browser and device')} value={form.environment} onChange={set('environment')} maxLength={120} />
        </div>
        {action.notice}
        <Button type="submit" busy={action.busy}>{t('Save')}</Button>
      </Form>
    </Dialog>
  );
}
