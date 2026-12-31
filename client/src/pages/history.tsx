import { useText } from '../text';

export type Line = { id: number; action: string; data: Record<string, any>; created_at: string; full_name: string | null };
/** One sentence for each kind of history line. */
export const sentences: Record<string, string> = {
  'bug.reported': 'reported this bug', 'picture.added': 'added the picture {name}', 'picture.removed': 'removed the picture {name}', 'test.linked': 'linked the failed test "{title}"',
  'need.added': 'added the requirement "{title}"', 'case.written': 'wrote {case} {title}', 'case.changed': 'changed {case} {title}', 'case.status': 'set {case} to {to}', 'run.started': 'started "{name}" with {tests} tests', 'run.closed': 'closed "{name}"',
  'results.imported': 'brought in "{name}": {tests} tests, {failed} failed', 'test.done': 'tested "{title}": {result}', 'release.added': 'added release {name}', 'release.out': 'released {name}',
  login: 'logged in', 'password.changed': 'changed the password', 'access.refused': 'was refused at {page}', 'person.added': 'added {name} as {role}', 'person.changed': 'changed the login of {name}',
  'project.added': 'added the project {name}', 'members.changed': 'changed the team of {name}', 'token.made': 'made a new key for {name}',
};
export function useSentence() {
  const { t, word } = useText();
  return (line: Line) => {
    const { action, data } = line;
    if (action === 'bug.moved') return data.resolution && data.resolution !== 'fixed' ? t('closed it: {result}', { result: word(data.resolution) }) : t('moved it from "{from}" to "{to}"', { from: word(data.from), to: word(data.to) });
    if (action === 'bug.changed') {
      const long = ['steps', 'expected', 'actual', 'title'].includes(data.field), show = (v: string) => (['severity', 'priority'].includes(data.field) ? word(v) : v) || '–';
      return long ? t('changed the text: {field}', { field: word(data.field) }) : t('changed {field} from {from} to {to}', { field: word(data.field), from: show(data.from), to: show(data.to) });
    }
    const values = Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === 'string' || typeof v === 'number').map(([k, v]) => [k, ['result', 'role', 'to'].includes(k) ? word(v) : v]));
    return t(sentences[action] ?? action, values);
  };
}
