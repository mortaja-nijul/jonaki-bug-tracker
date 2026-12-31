import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, useLoad } from '../api';
import { useText } from '../text';
import { Loaded, Page, Panel } from '../ui';

export const sentences: Record<string, string> = {
  new_bug: 'New bug to sort: {bug} {title}', critical_bug: 'Critical bug! Look at it now: {bug} {title}', given_to_you: 'You got a bug to fix: {bug} {title}', ready_to_check: 'A fix is ready. Please check it: {bug} {title}',
  still_broken: 'It is still broken: {bug} {title}', came_back: 'A closed bug came back: {bug} {title}', fixed: 'Fixed and checked: {bug} {title}', closed: 'Closed: {bug} {title}', comment: '{name} wrote about {bug}',
  case_to_approve: 'A test case waits for you: {case} {title}', tests_for_you: 'You have new tests to run: {name}', release_out: 'Release {name} is out',
};
export function Alerts() {
  const { t, time } = useText();
  const alerts = useLoad<{ id: number; kind: string; data: Record<string, string>; link: string; is_read: boolean; created_at: string }[]>('/notifications');
  // The new ones stay marked on this page, and count as read from now on.
  useEffect(() => { if (alerts.data?.some((a) => !a.is_read)) void api.post('/notifications/read').catch(() => {}); }, [alerts.data]);
  return (
    <Page title={t('Alerts')}>
      <Panel className="max-w-3xl"><Loaded from={alerts} empty={t('Nothing new. Enjoy the quiet.')}>{(list) => <ul className="-my-2 divide-y divide-line">{list.map((a) => (
        <li key={a.id} className="flex items-start gap-3 py-3"><span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${a.is_read ? '' : 'bg-main outline-1 outline-link'}`}>{!a.is_read && <span className="sr-only">{t('New')}</span>}</span>
          <div><Link to={a.link} className="font-semibold hover:underline">{t(sentences[a.kind], a.data)}</Link><div className="text-sm text-muted">{time(a.created_at)}</div></div></li>
      ))}</ul>}</Loaded></Panel>
    </Page>
  );
}
