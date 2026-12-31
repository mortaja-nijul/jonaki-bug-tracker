import { Bell, Bug, ChartNoAxesColumn, ClipboardCheck, FlaskConical, FolderCog, History, House, Languages, ListChecks, LogOut, Menu, MessageSquarePlus, Rocket, Target, Users, X, type LucideIcon } from 'lucide-react';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { api, session, useLoad } from './api';
import { Alerts } from './pages/Alerts';
import { BugPage } from './pages/BugPage';
import { Bugs } from './pages/Bugs';
import { CasePage, Cases } from './pages/Cases';
import { ClientHome, MyReports } from './pages/Client';
import { Coverage } from './pages/Coverage';
import { HistoryPage, People, Projects } from './pages/Admin';
import { Login } from './pages/Login';
import { ReleasePage } from './pages/Release';
import { Reports } from './pages/Reports';
import { RunPage, Runs } from './pages/Runs';
import { Work } from './pages/Work';
import { TextProvider, useText } from './text';
import { cx, Notice, ToastArea, useToast } from './ui';

export type Project = { id: number; key: string; name: string };
export type User = { id: number; full_name: string; email: string; role: string; is_demo: boolean; permissions: string[]; projects: Project[] };
type Item = { path: string; label: string; icon: LucideIcon; page: ReactNode };

const pages = {
  work: { path: '/', label: 'My work', icon: House, page: <Work /> },
  bugs: { path: '/bugs', label: 'Bugs', icon: Bug, page: <Bugs /> },
  cases: { path: '/cases', label: 'Test cases', icon: ListChecks, page: <Cases /> },
  runs: { path: '/runs', label: 'Test runs', icon: FlaskConical, page: <Runs /> },
  coverage: { path: '/coverage', label: 'Coverage', icon: Target, page: <Coverage /> },
  release: { path: '/release', label: 'Release check', icon: Rocket, page: <ReleasePage /> },
  reports: { path: '/reports', label: 'Reports', icon: ChartNoAxesColumn, page: <Reports /> },
} satisfies Record<string, Item>;
const { work, bugs, cases, runs, coverage, release, reports } = pages;
/** The menu of each role. This decides what people see; the server decides what they may do. */
export const menus: Record<string, Item[]> = {
  project_manager: [work, bugs, release, coverage, reports, runs, cases],
  qa_lead: [work, bugs, cases, runs, coverage, release, reports],
  tester: [work, runs, bugs, cases, coverage, release],
  developer: [work, bugs, cases, runs, release],
  client: [{ path: '/', label: 'Progress', icon: ClipboardCheck, page: <ClientHome /> }, { path: '/my-reports', label: 'My reports', icon: MessageSquarePlus, page: <MyReports /> }],
  admin: [{ path: '/', label: 'People', icon: Users, page: <People /> }, { path: '/projects', label: 'Projects', icon: FolderCog, page: <Projects /> }, { path: '/history', label: 'History', icon: History, page: <HistoryPage /> }],
};

const Me = createContext<{ user: User; project: Project; can: (permission: string) => boolean }>(null!);
export const useMe = () => useContext(Me);

export function LanguageSwitch({ className }: { className?: string }) {
  const { language, setLanguage } = useText();
  return (
    <button type="button" onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')} lang={language === 'en' ? 'bn' : 'en'} className={cx('inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors duration-300', className)}>
      <Languages size={18} aria-hidden />{language === 'en' ? 'বাংলা' : 'English'}
    </button>
  );
}
export const Logo = ({ size = 34 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="6 2 36 42" aria-hidden><circle cx="24" cy="33" r="11" fill="#D3DE2B" opacity=".22" /><path d="M22 16C14 12 8 16 7 23c6 3 12 1 15-4zM26 16c8-4 14 0 15 7-6 3-12 1-15-4z" fill="#8E9A6B" /><path d="M20 9 17 5M28 9l3-4" stroke="#F1F4D6" strokeWidth="2" strokeLinecap="round" /><circle cx="24" cy="12.5" r="5" fill="#F1F4D6" /><path d="M19 19h10v7H19z" fill="#F1F4D6" /><path d="M19 27.5h10V34a5 6.5 0 0 1-10 0z" fill="#D3DE2B" /></svg>
);

function Shell({ user }: { user: User }) {
  const { t, word, digits } = useText();
  const go = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false); // the menu on a phone
  const [projectId, setProjectId] = useState(user.projects[0]?.id);
  const project = user.projects.find((p) => p.id === projectId)!;
  const menu = menus[user.role];
  const alerts = useLoad<{ is_read: boolean }[]>('/notifications');
  useEffect(() => { const timer = setInterval(alerts.reload, 20_000); return () => clearInterval(timer); }, [alerts.reload]);
  const unread = alerts.data?.filter((a) => !a.is_read).length ?? 0;
  async function logOut() { toast(''); try { await api.post('/auth/logout'); } finally { go('/'); session.ended(); } }
  const item = (active: boolean) => cx('flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] font-semibold transition-colors duration-300', active ? 'bg-main text-ink' : 'text-moon hover:bg-night-2');

  return (
    <div className="min-h-dvh lg:flex">
      {/* A side menu on a computer. On a phone or tablet it is a bar at the top, and the button opens the menu. */}
      <aside className={cx('on-night sticky top-0 z-40 flex flex-col overflow-y-auto bg-night text-moon lg:h-dvh lg:w-60 lg:shrink-0 lg:p-3', open && 'h-dvh')}>
        <div className="flex items-center gap-2.5 px-4 py-2.5 text-xl font-semibold lg:mb-5 lg:px-2 lg:pb-0 lg:pt-2"><Logo />{t('Jonaki')}
          <button type="button" aria-expanded={open} aria-label={open ? t('Close the menu') : t('Open the menu')} onClick={() => setOpen(!open)} className="relative ml-auto grid size-11 place-items-center rounded-lg hover:bg-night-2 lg:hidden">{open ? <X size={24} aria-hidden /> : <Menu size={24} aria-hidden />}{!open && unread > 0 && <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-main" />}</button>
        </div>
        <div className={cx('flex-1 flex-col px-3 pb-4 lg:flex lg:p-0', open ? 'flex' : 'hidden')}>
        {user.projects.length > 0 && (
          <label className="mb-4 block px-1 text-sm text-moon/80">{t('Project')}
            <select value={projectId} onChange={(e) => { setProjectId(Number(e.target.value)); setOpen(false); go('/'); }} className="mt-1 w-full rounded-lg border border-moon/40 bg-night-2 px-2.5 py-2 text-[15px] font-semibold text-moon">
              {user.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        <nav aria-label={t('Main menu')} className="space-y-1">
          {menu.map(({ path, label, icon: Icon }) => <NavLink key={path} to={path} end={path === '/'} onClick={() => setOpen(false)} className={({ isActive }) => item(isActive)}><Icon size={19} aria-hidden />{t(label)}</NavLink>)}
          <NavLink to="/alerts" onClick={() => { setOpen(false); setTimeout(alerts.reload, 800); }} className={({ isActive }) => item(isActive)}>
            <Bell size={19} aria-hidden />{t('Alerts')}{unread > 0 && <span className="ml-auto rounded-full bg-moon px-2 text-sm text-ink" aria-label={t('{n} new', { n: unread })}>{digits(unread)}</span>}
          </NavLink>
        </nav>
        <div className="mt-auto space-y-1 pt-6">
          <LanguageSwitch className="w-full gap-3 text-moon hover:bg-night-2" />
          <button type="button" onClick={logOut} className={item(false)}><LogOut size={19} aria-hidden />{t('Log out')}</button>
          <div className="border-t border-moon/20 px-3 pt-3"><div className="font-semibold leading-tight">{user.full_name}</div><div className="text-sm text-moon/80">{word(user.role)}</div></div>
        </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-6 xl:px-8">
        <div className="mx-auto max-w-[78rem]">
          {!project && user.role !== 'admin' ? <Notice>{t('You are not in a project yet. Ask an admin to add you.')}</Notice> : (
            <Me key={projectId} value={{ user, project, can: (p) => user.permissions.includes(p) }}>
              <Routes>
                {menu.map((m) => <Route key={m.path} path={m.path} element={m.page} />)}
                <Route path="/alerts" element={<Alerts />} />
                {user.role !== 'admin' && <Route path="/bugs/:id" element={<BugPage />} />}
                {user.permissions.includes('team:see') && <><Route path="/cases/:id" element={<CasePage />} /><Route path="/runs/:id" element={<RunPage />} /></>}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Me>
          )}
        </div>
      </main>
    </div>
  );
}

function App() {
  const { t } = useText();
  const [user, setUser] = useState<User | null>();
  const refresh = () => api.get<User>('/auth/me').then(setUser, () => setUser(null));
  useEffect(() => { session.ended = () => setUser(null); void refresh(); }, []);
  if (user === undefined) return <p className="grid min-h-dvh place-items-center bg-night text-moon">{t('Waking up the fireflies…')}</p>;
  if (!user) return <Login onLogin={refresh} />;
  return <Shell key={user.id} user={user} />;
}
export const Root = () => <TextProvider><ToastArea><App /></ToastArea></TextProvider>;
