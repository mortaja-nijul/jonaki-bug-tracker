import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMe } from '../App';
import { api, useLoad } from '../api';
import { useText } from '../text';
import { Button, Dialog, Form, Input, linkStyle, Select, Tag, TextArea, useAction } from '../ui';
import { PicturePicker, type NewPicture } from './Pictures';

export type Similar = { id: number; number: number; title: string; status: string; severity: string };
/** Asks "is this already reported?" while someone types. It waits until the typing stops. */
export function useSimilar(title: string, on = true) {
  const { project } = useMe();
  const [found, setFound] = useState<Similar[]>([]);
  useEffect(() => {
    if (!on || title.trim().length < 5) { setFound([]); return; }
    let current = true;
    const timer = setTimeout(() => api.post<Similar[]>(`/projects/${project.id}/similar`, { title }).then((list) => current && setFound(list), () => {}), 350);
    return () => { current = false; clearTimeout(timer); };
  }, [title, on, project.id]);
  return found;
}

export function NewBug({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t, word } = useText();
  const { project, can } = useMe();
  const team = can('team:see');
  const releases = useLoad<{ id: number; name: string; status: string }[]>(team ? `/projects/${project.id}/releases` : null);
  const [bug, setBug] = useState({ title: '', steps: '', expected: '', actual: '', environment: '', area: '', severity: 'medium', releaseId: '' });
  const [pictures, setPictures] = useState<NewPicture[]>([]);
  const similar = useSimilar(bug.title, team);
  const action = useAction();
  const set = (name: keyof typeof bug) => (e: string | { target: { value: string } }) => setBug({ ...bug, [name]: typeof e === 'string' ? e : e.target.value });
  const save = () => action.run(async () => {
    const saved = await api.post(`/projects/${project.id}/bugs`, { ...bug, releaseId: bug.releaseId ? Number(bug.releaseId) : null });
    // The bug is safe now. A picture that fails must not make someone report it twice.
    for (const { name, data, marks } of pictures) await api.post(`/bugs/${saved.id}/pictures`, { name, data, marks }).catch(() => {});
    onSaved(); onClose();
  }, t('Saved. Thank you.'));
  return (
    <Dialog title={t('Report a bug')} onClose={onClose} wide>
      <Form onSubmit={save}>
        <Input label={t('What is wrong?')} hint={t('One short sentence, such as "Transfer is sent twice on a slow connection".')} value={bug.title} onChange={set('title')} required minLength={5} maxLength={140} autoFocus />
        {similar.length > 0 && (
          <div className="calm rounded-lg bg-warn-tint p-4 text-sm" role="status">
            <p className="font-semibold text-warn">{t('Is it one of these? Then you do not need a new one.')}</p>
            <ul className="mt-2 space-y-1.5">{similar.map((s) => <li key={s.id} className="flex items-baseline justify-between gap-3"><Link to={`/bugs/${s.id}`} className={linkStyle}>{project.key}-{s.number} {s.title}</Link><Tag value={s.status} /></li>)}</ul>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextArea label={t('How can we see it?')} hint={t('One step on each line.')} value={bug.steps} onChange={set('steps')} rows={5} className="sm:col-span-2" placeholder={'1. \n2. \n3. '} />
          <TextArea label={t('What should happen?')} value={bug.expected} onChange={set('expected')} />
          <TextArea label={t('What happens instead?')} value={bug.actual} onChange={set('actual')} />
          <Select label={t('How bad is it?')} value={bug.severity} onChange={set('severity')}>{(['critical', 'high', 'medium', 'low'] as const).map((s) => <option key={s} value={s}>{word(s)}: {t(meaning[s])}</option>)}</Select>
          <Input label={t('Part of the app')} value={bug.area} onChange={set('area')} maxLength={60} />
          <Input label={t('Browser and device')} value={bug.environment} onChange={set('environment')} maxLength={120} placeholder="Chrome, Windows 11" />
          {team && <Select label={t('Release')} value={bug.releaseId} onChange={set('releaseId')}><option value="">{t('Not sure')}</option>{releases.data?.filter((r) => r.status === 'open').map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>}
        </div>
        <PicturePicker pictures={pictures} onChange={setPictures} />
        {action.notice}
        <Button type="submit" busy={action.busy}>{t('Save bug')}</Button>
      </Form>
    </Dialog>
  );
}
export const meaning = { critical: 'data or money is lost, or nothing works', high: 'an important part does not work', medium: 'it works, but not well', low: 'a small thing, such as a wrong word' };
