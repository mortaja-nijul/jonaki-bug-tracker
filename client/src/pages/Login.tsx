import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LanguageSwitch, Logo } from '../App';
import { api, useLoad } from '../api';
import { Grass, Light } from '../Fireflies';
import { useText } from '../text';
import { Button, Form, Input, useAction } from '../ui';

const lights = [[56, 14, 14], [84, 24, 9], [74, 45, 20], [90, 58, 11], [14, 55, 8], [38, 57, 13], [87, 71, 9], [22, 24, 9], [91, 83, 15], [66, 84, 8]];
export const does: Record<string, string> = {
  project_manager: 'Decides when a release goes out', qa_lead: 'Sorts bugs and plans the testing', tester: 'Runs tests and reports bugs', developer: 'Fixes bugs', client: 'Follows the progress', admin: 'Manages people and projects',
};
type Demo = { logins: { full_name: string; email: string; role: string }[]; password: string };

export function Login({ onLogin }: { onLogin: () => Promise<void> }) {
  const { t, word } = useText();
  const go = useNavigate();
  const demo = useLoad<Demo>('/demo-logins');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const action = useAction();
  const enter = (e: string, p: string) => action.run(async () => { await api.post('/auth/login', { email: e, password: p }); go('/'); await onLogin(); });

  return (
    <div className="calm grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="on-night relative flex flex-col justify-between gap-6 overflow-hidden bg-night p-6 sm:p-10 text-moon">
        {lights.map(([x, y, px], i) => <span key={i} aria-hidden className="absolute hidden lg:block" style={{ left: `${x}%`, top: `${y}%` }}><Light px={px} slow={i * 0.7} /></span>)}
        <Grass className="h-20 lg:h-32" />
        <div className="relative flex items-center gap-3 text-2xl font-semibold"><Logo size={44} />{t('Jonaki')}</div>
        <p className="relative max-w-md text-balance text-4xl font-semibold leading-[1.1] lg:text-5xl">{t('Every bug gives a little light.')}</p>
        <div className="relative max-w-md pb-16 lg:pb-24">
          <p className="text-lg">{t('Jonaki means firefly. Test cases, test runs and bugs of a software team, in one place.')}</p>
          <p className="mt-6 text-sm text-moon/85">{t('Demo project. All people and bugs are made up.')} {t('Designed and built by')} <a href="https://github.com/mortaja-nijul" target="_blank" rel="noreferrer" className="font-semibold text-moon underline underline-offset-4">Mortaja Nijul</a></p>
        </div>
      </div>
      <div className="flex flex-col p-4 sm:p-6">
        <div className="flex justify-end"><LanguageSwitch className="text-muted hover:bg-tint hover:text-ink" /></div>
        <div className="m-auto w-full max-w-xl space-y-8 py-4">
          {!!demo.data?.logins.length && (
            <section>
              <h1>{t('Try one role')}</h1>
              <p className="mb-4 mt-1 text-muted">{t('One click logs you in. No password needed.')}</p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {demo.data.logins.map((d) => (
                  <button key={d.email} type="button" disabled={action.busy} onClick={() => enter(d.email, demo.data!.password)}
                    className="rounded-lg border border-line bg-card px-4 py-3 text-left transition-colors duration-300 hover:border-link hover:bg-tint disabled:opacity-60">
                    <span className="block font-semibold">{word(d.role)} <span className="font-normal text-muted">{d.full_name}</span></span><span className="block text-sm text-muted">{t(does[d.role])}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
          <section>
            <h2 className="mb-3">{t('Or log in with your own email')}</h2>
            <Form onSubmit={() => enter(email, password)}>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Input label={t('Email')} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
                <Input label={t('Password')} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
              </div>
              {action.notice}
              <Button type="submit" busy={action.busy}>{t('Log in')}</Button>
            </Form>
          </section>
        </div>
      </div>
    </div>
  );
}
