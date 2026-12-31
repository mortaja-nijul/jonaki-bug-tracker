import { Check, Plus, Rocket, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMe } from '../App';
import { api, useLoad } from '../api';
import { useText } from '../text';
import { Button, cx, Dialog, Form, Input, Loaded, Notice, Page, TextArea, useAction } from '../ui';
import { ReleaseChoice, useRelease, type Release } from './Coverage';

type Rule = { rule: string; ok: boolean; value: number; limit?: number; items: { label: string; link?: string }[] };
type Result = { release: Release; ready: boolean; checks: Rule[] };
export const questions: Record<string, [title: string, yes: string, no: string]> = {
  needs_tested: ['Does every requirement have a test?', 'Yes, all of them.', 'Without a test: {n}'],
  all_run: ['Did we run every test?', 'Yes, all of them.', 'Not tested yet: {n}'],
  pass_rate: ['Do enough tests pass?', '{n}% pass. {limit}% is needed.', '{n}% pass. {limit}% is needed.'],
  no_serious: ['Is it free of serious bugs?', 'Yes, no critical or high bug is open.', 'Open critical or high bugs: {n}'],
  fixes_checked: ['Did somebody check every fix?', 'Yes, all of them.', 'Fixes waiting for a check: {n}'],
};

export function ReleasePage() {
  const { t, date } = useText();
  const { project, can } = useMe();
  const from = useRelease();
  const check = useLoad<Result>(from.release ? `/projects/${project.id}/releases/${from.release.id}/check` : null);
  const [open, setOpen] = useState<'new' | 'decide' | null>(null);
  return (
    <Page title={t('Release check')} intro={t('Five questions to answer before the software goes to real users.')} action={<><ReleaseChoice from={from} />{can('release:manage') && <Button kind="soft" icon={Plus} className="self-end" onClick={() => setOpen('new')}>{t('Add a release')}</Button>}</>}>
      {from.releases.data && !from.release ? <Notice>{t('Add a release first.')}</Notice> : (
        <Loaded from={check}>{({ release, ready, checks }) => (
          <div className="overflow-hidden rounded-lg border border-line bg-card">
            <div className={cx('flex flex-wrap items-center justify-between gap-4 p-6', release.status === 'released' ? 'bg-night text-moon' : ready ? 'bg-main' : 'bg-warn-tint')}>
              <div><p className="text-2xl font-semibold">{release.status === 'released' ? t('{name} is out', { name: release.name }) : ready ? t('{name} is ready', { name: release.name }) : t('{name} is not ready yet', { name: release.name })}</p>
                <p className="mt-1">{release.status === 'released' ? t('{person} released it on {day}.', { person: release.decided_name ?? '', day: date(release.decided_at!) }) : t('{n} of 5 checks are green. Planned for {day}.', { n: checks.filter((c) => c.ok).length, day: date(release.due_on) })}</p>
                {release.status === 'released' && release.decision_note && <p className="mt-1">“{release.decision_note}”</p>}</div>
              {release.status === 'open' && can('release:manage') && <Button kind={ready ? 'soft' : 'soft'} icon={Rocket} onClick={() => setOpen('decide')}>{t('Release {name}', { name: release.name })}</Button>}
            </div>
            <ul className="divide-y divide-line px-6">{checks.map((c) => {
              const [title, yes, no] = questions[c.rule];
              return (
                <li key={c.rule} className="flex gap-4 py-4">
                  <span className={cx('mt-0.5 grid size-7 shrink-0 place-items-center rounded-full', c.ok ? 'bg-good-tint text-good' : 'bg-bad-tint text-bad')}>{c.ok ? <Check size={17} aria-hidden /> : <X size={17} aria-hidden />}<span className="sr-only">{c.ok ? t('Yes') : t('No')}</span></span>
                  <div className="min-w-0 flex-1"><h2>{t(title)}</h2><p className="text-muted">{t(c.ok ? yes : no, { n: c.value, limit: c.limit ?? 0 })}</p>
                    {!c.ok && c.items.length > 0 && <details className="mt-1 text-sm"><summary className="w-fit font-semibold text-link">{t('Show the list')}</summary><ul className="mt-2 space-y-1.5">{c.items.map((i) => <li key={i.label}>{i.link ? <Link to={i.link} className="hover:underline">{i.label}</Link> : i.label}</li>)}</ul></details>}</div>
                </li>
              );
            })}</ul>
          </div>
        )}</Loaded>
      )}
      {open === 'new' && <NewRelease onClose={() => setOpen(null)} onSaved={from.releases.reload} />}
      {open === 'decide' && check.data && <Decide result={check.data} onClose={() => setOpen(null)} onSaved={() => { from.releases.reload(); check.reload(); }} />}
    </Page>
  );
}
function Decide({ result, onClose, onSaved }: { result: Result; onClose: () => void; onSaved: () => void }) {
  const { t } = useText();
  const { project } = useMe();
  const [note, setNote] = useState('');
  const action = useAction();
  const { release, ready } = result;
  return (
    <Dialog title={t('Release {name}', { name: release.name })} onClose={onClose}>
      <Form onSubmit={() => action.run(async () => { await api.post(`/projects/${project.id}/releases/${release.id}/decide`, { note }); onSaved(); onClose(); }, t('{name} is out', { name: release.name }))}>
        {ready ? <p>{t('All five checks are green. The whole team and the client will be told.')}</p> : <Notice tone="warn">{t('Not all checks are green. You can still release, but your reason stays in the history with your name.')}</Notice>}
        <TextArea label={ready ? t('Note (optional)') : t('Why do you release anyway?')} value={note} onChange={setNote} required={!ready} minLength={ready ? undefined : 10} maxLength={1000} />
        {action.notice}
        <Button type="submit" kind={ready ? 'main' : 'danger'} busy={action.busy}>{ready ? t('Release it') : t('Release it anyway')}</Button>
      </Form>
    </Dialog>
  );
}
function NewRelease({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useText();
  const { project } = useMe();
  const [form, setForm] = useState({ name: '', dueOn: '', minPass: '95' });
  const action = useAction();
  return (
    <Dialog title={t('Add a release')} onClose={onClose}>
      <Form onSubmit={() => action.run(async () => { await api.post(`/projects/${project.id}/releases`, { ...form, minPass: Number(form.minPass) }); onSaved(); onClose(); }, t('Saved.'))}>
        <Input label={t('Name')} placeholder="1.2" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={40} autoFocus />
        <Input label={t('Planned day')} type="date" value={form.dueOn} onChange={(e) => setForm({ ...form, dueOn: e.target.value })} required />
        <Input label={t('How many tests must pass, in percent')} type="number" min={0} max={100} value={form.minPass} onChange={(e) => setForm({ ...form, minPass: e.target.value })} required />
        {action.notice}
        <Button type="submit" busy={action.busy}>{t('Save')}</Button>
      </Form>
    </Dialog>
  );
}
