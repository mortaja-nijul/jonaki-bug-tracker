import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMe } from '../App';
import { useLoad } from '../api';
import { Field } from '../Fireflies';
import { useText } from '../text';
import { linkStyle, Loaded, Page, Panel, Tag } from '../ui';

type BugLine = { id: number; number: number; title: string; severity: string; assigned_name: string | null; updated_at: string };
type TestLine = { id: number; run_id?: number; number: number; title: string; run_name?: string; area?: string };
type WorkData = { lights: { id: number; number: number; title: string; severity: string }[] } & Partial<Record<'to_sort' | 'to_check' | 'fixing' | 'next' | 'free' | 'forgotten', BugLine[]>> & { my_tests?: TestLine[]; drafts?: TestLine[] };

export const bugLists: [keyof WorkData, string, string][] = [
  ['fixing', 'You are fixing', 'Nothing. Start one from the list of your bugs.'], ['next', 'Your next bugs', 'No bug is waiting for you.'], ['free', 'Free to take', 'Every bug has a developer.'],
  ['to_sort', 'New bugs to sort', 'All new bugs are sorted.'], ['to_check', 'Is it really fixed?', 'No fix is waiting for a check.'], ['forgotten', 'Nobody touched these for a week', 'No bug is forgotten.'],
];

export function Work() {
  const { t, shortDate } = useText();
  const { user, project } = useMe();
  const work = useLoad<WorkData>(`/projects/${project.id}/work`);
  const list = (title: string, empty: string, lines: ReactNode[]) => (
    <Panel key={title} title={`${t(title)}${lines.length ? ` (${t('{n}', { n: lines.length })})` : ''}`}>
      {lines.length ? <ul className="-my-1 divide-y divide-line">{lines}</ul> : <p className="text-muted">{t(empty)}</p>}
    </Panel>
  );
  return (
    <Page title={t('Hello, {name}', { name: user.full_name.split(' ')[0] })} intro={t('This is waiting for you in {project}.', { project: project.name })}>
      <Loaded from={work}>{(w) => (
        <>
          <Field bugs={w.lights} projectKey={project.key} />
          <div className="gap-5 xl:columns-2 [&>section]:mb-5 [&>section]:break-inside-avoid">
            {bugLists.filter(([name]) => w[name]).map(([name, title, empty]) => list(title, empty, (w[name] as BugLine[]).map((b) => (
              <li key={b.id} className="flex items-baseline gap-3 py-2.5">
                <Link to={`/bugs/${b.id}`} className="min-w-0 flex-1 hover:underline"><span className="text-muted">{project.key}-{b.number}</span> <span className="font-semibold">{b.title}</span></Link>
                {name === 'forgotten' && <span className="whitespace-nowrap text-sm text-muted">{shortDate(b.updated_at)}</span>}
                <Tag value={b.severity} />
              </li>
            ))))}
            {w.my_tests && list('Your tests to run', 'You have no tests to run.', w.my_tests.map((i) => (
              <li key={i.id} className="py-2.5"><Link to={`/runs/${i.run_id}?test=${i.id}`} className="font-semibold hover:underline">{i.title}</Link><div className="text-sm text-muted">{i.run_name}</div></li>
            )))}
            {w.drafts && list('Test cases to approve', 'No test case is waiting.', w.drafts.map((c) => (
              <li key={c.id} className="py-2.5"><Link to={`/cases/${c.id}`} className="font-semibold hover:underline">{c.title}</Link><div className="text-sm text-muted">{c.area}</div></li>
            )))}
          </div>
          <p><Link to="/bugs" className={linkStyle}>{t('See all bugs')}</Link></p>
        </>
      )}</Loaded>
    </Page>
  );
}
