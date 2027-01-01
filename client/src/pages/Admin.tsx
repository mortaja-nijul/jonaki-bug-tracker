import { KeyRound, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import { useMe } from '../App';
import { api, useLoad } from '../api';
import { useText } from '../text';
import { Button, Dialog, Form, Input, Loaded, Notice, Page, Panel, Select, Table, Tag, TextArea, useAction } from '../ui';
import { useSentence, type Line } from './history';

const roles = ['project_manager', 'qa_lead', 'tester', 'developer', 'client', 'admin'];
type Person = { id: number; full_name: string; email: string; role: string; is_active: boolean; is_demo: boolean; projects: string[] };
type ProjectRow = { id: number; key: string; name: string; description: string; has_token: boolean; member_ids: number[] };

export function People() {
  const { t, word } = useText();
  const { user } = useMe();
  const people = useLoad<Person[]>('/admin/people');
  const [adding, setAdding] = useState(false);
  const action = useAction();
  const change = (p: Person, body: object) => void action.run(() => api.patch(`/admin/people/${p.id}`, body), t('Saved.')).then(people.reload);
  const locked = (p: Person) => p.is_demo || p.id === user.id;
  return (
    <Page title={t('People')} intro={t('One person has one role. A change counts at once.')} action={<Button icon={Plus} onClick={() => setAdding(true)}>{t('Add a person')}</Button>}>
      {action.notice}
      <Panel><Loaded from={people}>{(list) => <Table rows={list} columns={[
        { head: t('Name'), cell: (p) => <><div className="font-semibold">{p.full_name}</div><div className="text-muted">{p.email}</div></> },
        { head: t('Role'), cell: (p) => locked(p) ? word(p.role) : <Select label={t('Role of {name}', { name: p.full_name })} hideLabel value={p.role} onChange={(e) => change(p, { role: e.target.value })} className="w-44">{roles.map((r) => <option key={r} value={r}>{word(r)}</option>)}</Select> },
        { head: t('Projects'), cell: (p) => p.projects.join(', ') || '–' }, { head: t('Login'), cell: (p) => <Tag value={p.is_active ? 'ready' : 'blocked'}>{p.is_active ? t('On') : t('Off')}</Tag> },
        { head: '', cell: (p) => locked(p) ? <span className="text-muted">{p.id === user.id ? t('You') : t('Demo login')}</span> : <Button kind="soft" busy={action.busy} onClick={() => change(p, { isActive: !p.is_active })}>{p.is_active ? t('Switch off') : t('Switch on')}</Button>, right: true },
      ]} />}</Loaded></Panel>
      {adding && <NewPerson onClose={() => setAdding(false)} onSaved={people.reload} />}
    </Page>
  );
}
function NewPerson({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t, word } = useText();
  const [form, setForm] = useState({ fullName: '', email: '', role: 'tester', password: '' });
  const action = useAction();
  const set = (name: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [name]: e.target.value });
  return (
    <Dialog title={t('Add a person')} onClose={onClose}>
      <Form onSubmit={() => action.run(async () => { await api.post('/admin/people', form); onSaved(); onClose(); }, t('Saved. Now add this person to a project.'))}>
        <Input label={t('Name')} value={form.fullName} onChange={set('fullName')} required minLength={2} maxLength={100} autoFocus /><Input label={t('Email')} type="email" value={form.email} onChange={set('email')} required />
        <Select label={t('Role')} value={form.role} onChange={set('role')}>{roles.map((r) => <option key={r} value={r}>{word(r)}</option>)}</Select>
        <Input label={t('First password')} type="password" autoComplete="new-password" hint={t('At least 8 characters, with letters and numbers.')} value={form.password} onChange={set('password')} required minLength={8} />
        {action.notice}
        <Button type="submit" busy={action.busy}>{t('Save')}</Button>
      </Form>
    </Dialog>
  );
}

export function Projects() {
  const { t, word } = useText();
  const projects = useLoad<ProjectRow[]>('/admin/projects');
  const people = useLoad<Person[]>('/admin/people');
  const [open, setOpen] = useState<{ kind: 'new' } | { kind: 'team' | 'key'; project: ProjectRow } | null>(null);
  return (
    <Page title={t('Projects')} intro={t('People see only the projects they are in.')} action={<Button icon={Plus} onClick={() => setOpen({ kind: 'new' })}>{t('Add a project')}</Button>}>
      <Loaded from={projects}>{(list) => <div className="grid items-start gap-5 xl:grid-cols-2">{list.map((p) => (
        <Panel key={p.id} title={`${p.name} (${p.key})`}>
          <p className="text-muted">{p.description}</p>
          <ul className="my-4 space-y-1 text-sm">{people.data?.filter((x) => p.member_ids.includes(x.id)).map((x) => <li key={x.id} className="flex justify-between gap-3"><span className="font-semibold">{x.full_name}</span><span className="text-muted">{word(x.role)}</span></li>)}</ul>
          <div className="flex flex-wrap gap-2"><Button kind="soft" icon={Users} onClick={() => setOpen({ kind: 'team', project: p })}>{t('Choose the team')}</Button><Button kind="soft" icon={KeyRound} onClick={() => setOpen({ kind: 'key', project: p })}>{p.has_token ? t('Change the robot key') : t('Make a robot key')}</Button></div>
        </Panel>
      ))}</div>}</Loaded>
      {open?.kind === 'new' && <NewProject onClose={() => setOpen(null)} onSaved={projects.reload} />}
      {open?.kind === 'team' && people.data && <Team project={open.project} people={people.data} onClose={() => setOpen(null)} onSaved={() => { projects.reload(); people.reload(); }} />}
      {open?.kind === 'key' && <RobotKey project={open.project} onClose={() => { setOpen(null); projects.reload(); }} />}
    </Page>
  );
}
function NewProject({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useText();
  const [form, setForm] = useState({ name: '', key: '', description: '' });
  const action = useAction();
  return (
    <Dialog title={t('Add a project')} onClose={onClose}>
      <Form onSubmit={() => action.run(async () => { await api.post('/admin/projects', form); onSaved(); onClose(); }, t('Saved. Now choose the team.'))}>
        <Input label={t('Name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={5} maxLength={140} autoFocus />
        <Input label={t('Short name')} hint={t('2 to 6 English letters. Bugs get numbers such as SHOP-1.')} value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value.toUpperCase() })} required minLength={2} maxLength={6} pattern="[A-Z]{2,6}" />
        <TextArea label={t('What is it?')} value={form.description} onChange={(description) => setForm({ ...form, description })} maxLength={1000} />
        {action.notice}
        <Button type="submit" busy={action.busy}>{t('Save')}</Button>
      </Form>
    </Dialog>
  );
}
function Team({ project, people, onClose, onSaved }: { project: ProjectRow; people: Person[]; onClose: () => void; onSaved: () => void }) {
  const { t, word } = useText();
  const [ids, setIds] = useState(project.member_ids);
  const action = useAction();
  return (
    <Dialog title={t('Team of {name}', { name: project.name })} onClose={onClose}>
      <Form onSubmit={() => action.run(async () => { await api.post(`/admin/projects/${project.id}/members`, { userIds: ids }); onSaved(); onClose(); }, t('Saved.'))}>
        <div className="space-y-2">{people.filter((p) => p.role !== 'admin').map((p) => <label key={p.id} className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-[var(--link)]" checked={ids.includes(p.id)} onChange={(e) => setIds(e.target.checked ? [...ids, p.id] : ids.filter((x) => x !== p.id))} />{p.full_name} <span className="text-sm text-muted">{word(p.role)}</span></label>)}</div>
        {action.notice}
        <Button type="submit" busy={action.busy}>{t('Save')}</Button>
      </Form>
    </Dialog>
  );
}
function RobotKey({ project, onClose }: { project: ProjectRow; onClose: () => void }) {
  const { t } = useText();
  const [token, setToken] = useState('');
  const action = useAction();
  return (
    <Dialog title={t('Robot key of {name}', { name: project.name })} onClose={onClose}>
      <div className="space-y-4">
        <p>{t('Automated tests use this key to send their results without a login.')}</p>
        {token ? <><Notice tone="warn">{t('Copy it now. It is shown only this one time.')}</Notice><p className="select-all break-all rounded-lg bg-night p-4 text-moon">{token}</p></>
          : <>{project.has_token && <Notice tone="warn">{t('The old key stops working when you make a new one.')}</Notice>}<Button busy={action.busy} onClick={() => void action.run(async () => setToken((await api.post(`/admin/projects/${project.id}/token`)).token))}>{t('Make a new key')}</Button></>}
        {action.notice}
      </div>
    </Dialog>
  );
}

export function HistoryPage() {
  const { t, time } = useText();
  const sentence = useSentence();
  const [before, setBefore] = useState<number[]>([]);
  const last = before.at(-1);
  const history = useLoad<(Line & { key: string | null; number: number | null })[]>(`/admin/history${last ? `?before=${last}` : ''}`);
  return (
    <Page title={t('History')} intro={t('Who did what, and when. Nobody can change it, not even an admin.')}>
      <Panel><Loaded from={history} empty={t('Nothing here yet.')}>{(list) => <>
        <Table rows={list} columns={[
          { head: t('When'), cell: (h) => <span className="whitespace-nowrap text-muted">{time(h.created_at)}</span> }, { head: t('Where'), cell: (h) => <span className="whitespace-nowrap">{h.number ? `${h.key}-${h.number}` : h.key ?? '–'}</span> },
          { head: t('What'), cell: (h) => <><span className="font-semibold">{h.full_name ?? t('Test robot')}</span> {sentence(h)}</> },
        ]} />
        <div className="mt-4 flex gap-2">{last && <Button kind="soft" onClick={() => setBefore(before.slice(0, -1))}>{t('Newer')}</Button>}{list.length === 50 && <Button kind="soft" onClick={() => setBefore([...before, list.at(-1)!.id])}>{t('Older')}</Button>}</div>
      </>}</Loaded></Panel>
    </Page>
  );
}
