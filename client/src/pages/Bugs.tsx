import { Columns3, MessageSquare, Plus, Rows3, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMe } from '../App';
import { api, useLoad } from '../api';
import { useText } from '../text';
import { Button, cx, Dialog, Input, Loaded, Page, Panel, Select, Table, Tag, useAction } from '../ui';
import { NewBug } from './NewBug';
import { needsAnswer, StepDialog, stepName, type Step } from './steps';

export type Bug = {
  id: number; number: number; title: string; severity: string; priority: string; status: string; resolution: string | null; area: string; release_id: number | null; release_name: string | null;
  assigned_to: number | null; assigned_name: string | null; reported_by: number; reported_name: string; reopened: number; version: number; comments: number; created_at: string; updated_at: string; steps_open: Step[];
};
const statuses = ['new', 'confirmed', 'fixing', 'to_check', 'done'];
const doneShown = 6;

export function Bugs() {
  const { t, word, shortDate } = useText();
  const { user, project, can } = useMe();
  const bugs = useLoad<Bug[]>(`/projects/${project.id}/bugs`);
  const [filter, setFilter] = useState({ text: '', severity: '', who: '', release: '' });
  const [view, setView] = useState<'board' | 'list'>('board');
  const [adding, setAdding] = useState(false);
  const [dragged, setDragged] = useState<Bug | null>(null);
  const [asking, setAsking] = useState<{ bug: Bug; steps: Step[] } | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const action = useAction();

  const set = (name: keyof typeof filter) => (e: { target: { value: string } }) => setFilter({ ...filter, [name]: e.target.value });
  const shown = (bugs.data ?? []).filter((b) => (!filter.text || `${project.key}-${b.number} ${b.title} ${b.area}`.toLowerCase().includes(filter.text.toLowerCase()))
    && (!filter.severity || b.severity === filter.severity) && (!filter.release || String(b.release_id) === filter.release)
    && (!filter.who || (filter.who === 'me' ? b.assigned_to === user.id || b.reported_by === user.id : filter.who === 'none' ? !b.assigned_to : String(b.assigned_to) === filter.who)));
  const developers = [...new Map((bugs.data ?? []).filter((b) => b.assigned_to).map((b) => [b.assigned_to!, b.assigned_name!]))];
  const releases = [...new Map((bugs.data ?? []).filter((b) => b.release_id).map((b) => [b.release_id!, b.release_name!]))];

  function drop(to: string) {
    const bug = dragged;
    setDragged(null);
    const options = bug?.steps_open.filter((s) => s.to === to) ?? [];
    if (!bug || !options.length) return;
    if (options.length > 1) { setStep(null); setAsking({ bug, steps: options }); return; }
    if (needsAnswer(bug.status, options[0])) { setStep(options[0]); setAsking({ bug, steps: options }); return; }
    void action.run(async () => { await api.post(`/bugs/${bug.id}/move`, { ...options[0], note: '', version: bug.version }); }, t('{bug} moved to "{status}".', { bug: `${project.key}-${bug.number}`, status: word(to) })).then(bugs.reload);
  }
  const close = () => { setAsking(null); setStep(null); };

  return (
    <Page title={t('Bugs')} intro={view === 'board' ? <><span className="pointer-coarse:hidden">{t('Drag a card to the next column. Only the steps of your role are open.')}</span><span className="hidden pointer-coarse:inline">{t('Open a bug to move it to the next step.')}</span></> : undefined}
      action={can('bug:report') && <Button icon={Plus} onClick={() => setAdding(true)}>{t('Report a bug')}</Button>}>
      <div className="flex flex-wrap items-end gap-3">
        <Input label={t('Search')} type="search" value={filter.text} onChange={set('text')} placeholder={`${project.key}-8`} className="w-full sm:w-56" />
        <Select label={t('Severity')} value={filter.severity} onChange={set('severity')} className="min-w-28 flex-1 sm:w-36 sm:flex-none"><option value="">{t('All')}</option>{['critical', 'high', 'medium', 'low'].map((s) => <option key={s} value={s}>{word(s)}</option>)}</Select>
        <Select label={t('Person')} value={filter.who} onChange={set('who')} className="min-w-36 flex-1 sm:w-48 sm:flex-none"><option value="">{t('Everyone')}</option><option value="me">{t('Mine')}</option><option value="none">{t('No developer yet')}</option>{developers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</Select>
        <Select label={t('Release')} value={filter.release} onChange={set('release')} className="min-w-24 flex-1 sm:w-28 sm:flex-none"><option value="">{t('All')}</option>{releases.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</Select>
        <div className="ml-auto flex overflow-hidden rounded-lg border border-line" role="group" aria-label={t('View')}>
          {([['board', Columns3, 'Board'], ['list', Rows3, 'List']] as const).map(([name, Icon, label]) => (
            <button key={name} type="button" aria-pressed={view === name} onClick={() => setView(name)} className={cx('flex min-h-10 items-center gap-2 px-3 text-sm font-semibold transition-colors duration-300', view === name ? 'bg-main' : 'bg-card hover:bg-tint')}><Icon size={17} aria-hidden />{t(label)}</button>
          ))}
        </div>
      </div>
      {action.notice}
      <Loaded from={bugs}>{() => view === 'list' ? (
        <Panel>
          {shown.length ? <Table rows={shown} columns={[
            { head: t('Bug'), cell: (b) => <span className="whitespace-nowrap text-muted">{project.key}-{b.number}</span> },
            { head: t('Title'), cell: (b) => <Link to={`/bugs/${b.id}`} className="font-semibold hover:underline">{b.title}</Link> },
            { head: t('Severity'), cell: (b) => <Tag value={b.severity} /> }, { head: t('Status'), cell: (b) => <Tag value={b.status}>{b.resolution ? word(b.resolution) : word(b.status)}</Tag> },
            { head: t('Developer'), cell: (b) => b.assigned_name ?? '–' }, { head: t('Release'), cell: (b) => b.release_name ?? '–' }, { head: t('Changed'), cell: (b) => <span className="whitespace-nowrap">{shortDate(b.updated_at)}</span>, right: true },
          ]} /> : <p className="text-muted">{t('No bug fits this search.')}</p>}
        </Panel>
      ) : (
        <div className="-mx-4 snap-x scroll-px-4 overflow-x-auto px-4 pb-2 sm:-mx-1 sm:px-1">
          <div className="grid min-w-[76rem] grid-cols-5 gap-3 sm:min-w-[60rem]">
            {statuses.map((status) => {
              const list = shown.filter((b) => b.status === status);
              const open = dragged?.steps_open.some((s) => s.to === status);
              const visible = status === 'done' ? [...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, doneShown) : list;
              return (
                <section key={status} aria-label={word(status)} onDragOver={(e) => { if (open) e.preventDefault(); }} onDrop={() => drop(status)}
                  className={cx('min-h-80 snap-start rounded-lg p-2 transition-colors duration-300', open ? 'bg-main/50 outline-2 -outline-offset-2 outline-dashed outline-link' : 'bg-[#eaedda]', dragged && !open && dragged.status !== status && 'opacity-50')}>
                  <h2 className="flex justify-between px-1.5 pb-2 pt-1 text-[15px]">{word(status)}<span className="font-normal text-muted">{t('{n}', { n: list.length })}</span></h2>
                  <ul className="space-y-2">
                    {visible.map((b) => (
                      <li key={b.id} draggable={!!b.steps_open.length} onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(b.id)); e.dataTransfer.effectAllowed = 'move'; setDragged(b); }} onDragEnd={() => setDragged(null)}
                        className={cx('calm relative rounded-md border border-line bg-card p-3 transition-colors duration-300 hover:border-link', b.steps_open.length > 0 && 'cursor-grab active:cursor-grabbing', status === 'done' && 'bg-card/60')}>
                        <Link to={`/bugs/${b.id}`} draggable={false} className="block font-semibold leading-snug after:absolute after:inset-0 hover:underline"><span className="block text-sm font-normal text-muted">{project.key}-{b.number}</span>{b.title}</Link>
                        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                          <Tag value={b.resolution ?? b.severity} />
                          {b.reopened > 0 && <span className="inline-flex items-center gap-1 text-bad" title={t('Times it came back: {n}', { n: b.reopened })}><RotateCcw size={14} aria-hidden />{t('{n}', { n: b.reopened })}<span className="sr-only">{t('Times it came back: {n}', { n: b.reopened })}</span></span>}
                          {b.comments > 0 && <span className="inline-flex items-center gap-1" title={t('Comments')}><MessageSquare size={14} aria-hidden />{t('{n}', { n: b.comments })}</span>}
                          {b.assigned_name && <span className="ml-auto">{b.assigned_name.split(' ')[0]}</span>}
                        </div>
                      </li>
                    ))}
                  </ul>
                  {list.length > visible.length && <button type="button" onClick={() => setView('list')} className="mt-2 w-full rounded-md py-2 text-sm font-semibold text-link hover:bg-card">{t('{n} more in the list', { n: list.length - visible.length })}</button>}
                </section>
              );
            })}
          </div>
        </div>
      )}</Loaded>
      {adding && <NewBug onClose={() => setAdding(false)} onSaved={bugs.reload} />}
      {asking && !step && (
        <Dialog title={t('How is it done?')} onClose={close}>
          <p className="mb-4 text-muted">{project.key}-{asking.bug.number} {asking.bug.title}</p>
          <div className="grid gap-2">{asking.steps.map((s) => <Button key={s.resolution} kind="soft" onClick={() => setStep(s)}>{t(stepName(asking.bug.status, s))}</Button>)}</div>
        </Dialog>
      )}
      {asking && step && <StepDialog bug={asking.bug} step={step} onClose={close} onDone={bugs.reload} />}
    </Page>
  );
}
