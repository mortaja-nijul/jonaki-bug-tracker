import { useState } from 'react';
import { useMe } from '../App';
import { api, useLoad } from '../api';
import { useText } from '../text';
import { Button, Dialog, Form, Select, TextArea, useAction } from '../ui';

export type Step = { to: string; resolution?: string; note: boolean };
export type Person = { id: number; full_name: string; role: string };

/** The words on the button of each step. */
export const names: Record<string, string> = {
  'new confirmed': 'Confirm', duplicate: 'It is a duplicate', not_a_bug: 'Not a bug', wont_fix: 'Do not fix', 'confirmed fixing': 'Start fixing', 'fixing confirmed': 'Give it back',
  'fixing to_check': 'Ready to check', fixed: 'It is fixed', 'to_check fixing': 'Still broken', 'done confirmed': 'It came back',
};
export const stepName = (from: string, step: Step) => names[step.resolution ?? `${from} ${step.to}`];
export const questions: Record<string, string> = {
  not_a_bug: 'Why is it not a bug?', wont_fix: 'Why will it not be fixed?', 'fixing confirmed': 'Why do you give it back?', 'fixing to_check': 'What did you change, and what should be checked?',
  'to_check fixing': 'What still goes wrong?', 'done confirmed': 'What happened?',
};
/** Some steps need an answer first. The others happen at once. */
export const needsAnswer = (from: string, step: Step) => step.note || step.resolution === 'duplicate' || (from === 'new' && step.to === 'confirmed');

export function StepDialog({ bug, step, onClose, onDone }: { bug: { id: number; number: number; title: string; status: string; version: number }; step: Step; onClose: () => void; onDone: () => void }) {
  const { t, word } = useText();
  const { project } = useMe();
  const [note, setNote] = useState('');
  const [choice, setChoice] = useState('');
  const action = useAction();
  const confirming = bug.status === 'new' && step.to === 'confirmed', duplicate = step.resolution === 'duplicate';
  const team = useLoad<Person[]>(confirming ? `/projects/${project.id}/team` : null);
  const bugs = useLoad<{ id: number; number: number; title: string; status: string; resolution: string | null }[]>(duplicate ? `/projects/${project.id}/bugs` : null);
  const question = questions[step.resolution ?? `${bug.status} ${step.to}`];
  const save = () => action.run(async () => {
    await api.post(`/bugs/${bug.id}/move`, { to: step.to, resolution: step.resolution, note, version: bug.version, ...(choice ? { [duplicate ? 'duplicateOf' : 'assignTo']: Number(choice) } : {}) });
    onDone(); onClose();
  }, t('{bug} moved to "{status}".', { bug: `${project.key}-${bug.number}`, status: word(step.to) }));
  return (
    <Dialog title={t(stepName(bug.status, step))} onClose={onClose}>
      <p className="mb-4 text-muted">{project.key}-{bug.number} {bug.title}</p>
      <Form onSubmit={save}>
        {confirming && (
          <Select label={t('Who should fix it?')} value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="">{t('Any developer may take it')}</option>
            {team.data?.filter((p) => p.role === 'developer').map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </Select>
        )}
        {duplicate && (
          <Select label={t('Which bug was reported first?')} value={choice} onChange={(e) => setChoice(e.target.value)} required>
            <option value="">{t('Choose a bug')}</option>
            {bugs.data?.filter((b) => b.id !== bug.id && b.resolution !== 'duplicate').sort((a, b) => a.number - b.number).map((b) => <option key={b.id} value={b.id}>{project.key}-{b.number} {b.title}</option>)}
          </Select>
        )}
        {question && <TextArea label={t(question)} value={note} onChange={setNote} required minLength={5} maxLength={1000} autoFocus />}
        {action.notice}
        <Button type="submit" busy={action.busy}>{t(stepName(bug.status, step))}</Button>
      </Form>
    </Dialog>
  );
}
