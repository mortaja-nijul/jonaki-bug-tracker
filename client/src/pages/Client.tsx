import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMe } from '../App';
import { useLoad } from '../api';
import { useText } from '../text';
import { Button, Loaded, Page, Panel, Table, Tag } from '../ui';
import { NewBug } from './NewBug';

type Release = { id: number; name: string; due_on: string; status: string; decided_at: string | null; ready: boolean; tests: { total: number; run: number; passed: number }; open_bugs: number; serious: number; fixed: number };

/** Simple answers for the client: what is out, what comes next, and how far it is. */
export function ClientHome() {
  const { t, date } = useText();
  const { user, project } = useMe();
  const progress = useLoad<{ releases: Release[] }>(`/projects/${project.id}/progress`);
  return (
    <Page title={t('Hello, {name}', { name: user.full_name.split(' ')[0] })} intro={t('This is how {project} is doing.', { project: project.name })}>
      <Loaded from={progress}>{({ releases }) => releases.map((r) => {
        const part = r.tests.total ? Math.floor((r.tests.passed * 100) / r.tests.total) : 0;
        return (
          <Panel key={r.id}>
            <div className="flex flex-wrap items-baseline justify-between gap-3"><h2 className="text-xl">{t('Release {name}', { name: r.name })}</h2><Tag value={r.status === 'released' ? 'released' : r.ready ? 'ready' : 'fixing'}>{r.status === 'released' ? t('Out since {day}', { day: date(r.decided_at!) }) : r.ready ? t('Ready to go out') : t('In work')}</Tag></div>
            {r.status === 'open' ? (
              <>
                <p className="mt-1 text-muted">{t('Planned for {day}.', { day: date(r.due_on) })}</p>
                <div className="mt-5 h-3 overflow-hidden rounded bg-[#e4e8d2]" role="img" aria-label={t('{n}% of the tests pass', { n: part })}><div className="h-full rounded-r bg-main transition-all duration-500" style={{ width: `${part}%` }} /></div>
                <p className="mt-2 font-semibold">{t('{n} of {all} tests pass.', { n: r.tests.passed, all: r.tests.total })}</p>
                <p className="mt-1">{r.serious ? t('Serious problems to fix first: {n}. Already fixed: {fixed}.', { n: r.serious, fixed: r.fixed }) : t('No serious problem is open. Already fixed: {fixed}.', { fixed: r.fixed })}</p>
              </>
            ) : <p className="mt-2">{t('Problems fixed in this release: {fixed}', { fixed: r.fixed })}</p>}
          </Panel>
        );
      })}</Loaded>
    </Page>
  );
}

export function MyReports() {
  const { t, word, date } = useText();
  const { project } = useMe();
  const bugs = useLoad<{ id: number; number: number; title: string; status: string; resolution: string | null; created_at: string }[]>(`/projects/${project.id}/my-bugs`);
  const [adding, setAdding] = useState(false);
  return (
    <Page title={t('My reports')} intro={t('Tell us when something is wrong. You see here what happens to it.')} action={<Button icon={Plus} onClick={() => setAdding(true)}>{t('Report a problem')}</Button>}>
      <Panel><Loaded from={bugs} empty={t('You have not reported anything yet.')}>{(list) => <Table rows={list} columns={[
        { head: t('Number'), cell: (b) => <span className="text-muted">{project.key}-{b.number}</span> }, { head: t('Title'), cell: (b) => <Link to={`/bugs/${b.id}`} className="font-semibold hover:underline">{b.title}</Link> },
        { head: t('Status'), cell: (b) => <Tag value={b.status}>{b.resolution ? word(b.resolution) : word(b.status)}</Tag> }, { head: t('Reported'), cell: (b) => date(b.created_at), right: true },
      ]} />}</Loaded></Panel>
      {adding && <NewBug onClose={() => setAdding(false)} onSaved={bugs.reload} />}
    </Page>
  );
}
