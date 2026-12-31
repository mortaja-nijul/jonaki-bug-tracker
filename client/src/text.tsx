import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { bangla, banglaErrors, banglaWords } from './bangla';

export type Language = 'en' | 'bn';
// Browsers can block storage, so a failure here must never break the page.
const read = () => { try { return localStorage.getItem('language'); } catch { return null; } };
const save = (value: string) => { try { localStorage.setItem('language', value); } catch { /* not important */ } };

/** Words that come from the database, such as a status or a role. */
export const englishWords: Record<string, string> = {
  to_check: 'To check', not_a_bug: 'Not a bug', wont_fix: 'Not fixing', qa_lead: 'QA lead', project_manager: 'Project manager',
  untested: 'Not tested', no_test: 'No test', not_run: 'Not tested yet', assigned_to: 'Developer', release_id: 'Release',
};
const plain = (value: string) => englishWords[value] ?? value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ');

function build(language: Language) {
  const bn = language === 'bn';
  const digits = (value: string | number) => (bn ? String(value).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]) : String(value));
  const locale = bn ? 'bn-BD' : 'en-GB', timeZone = 'Asia/Dhaka';
  return {
    language, digits,
    /** t('{n} new', { n: 3 }). Numbers are written in the right digits by themselves. */
    t: (text: string, values: Record<string, string | number> = {}) =>
      Object.entries(values).reduce((out, [name, value]) => out.replace(`{${name}}`, () => (typeof value === 'number' ? digits(value) : value)), (bn && bangla[text]) || text),
    word: (value: string) => (bn && banglaWords[value]) || plain(value),
    /** An error from the server. */
    error: (text: string) => (bn && banglaErrors[text]) || text,
    date: (value: string) => new Date(value).toLocaleDateString(locale, { timeZone, day: 'numeric', month: 'short', year: 'numeric' }),
    shortDate: (value: string) => new Date(value).toLocaleDateString(locale, { timeZone, day: 'numeric', month: 'short' }),
    time: (value: string) => new Date(value).toLocaleString(locale, { timeZone, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }),
  };
}
type Settings = ReturnType<typeof build> & { setLanguage: (l: Language) => void };
const Context = createContext<Settings>(null!);
export const useText = () => useContext(Context);

export function TextProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => (read() === 'bn' ? 'bn' : 'en'));
  useEffect(() => { document.documentElement.lang = language; save(language); }, [language]);
  return <Context value={{ ...build(language), setLanguage }}>{children}</Context>;
}
