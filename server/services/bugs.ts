import type { Db } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import type { User } from '../middleware';
import { can, type Permission } from '../permissions';
import { members, notify, record } from './records';

export type Status = 'new' | 'confirmed' | 'fixing' | 'to_check' | 'done';
export type Resolution = 'fixed' | 'duplicate' | 'not_a_bug' | 'wont_fix';
export type Bug = {
  id: number; project_id: number; key: string; number: number; title: string; severity: string; priority: string; status: Status; resolution: Resolution | null;
  reported_by: number; assigned_to: number | null; fixed_by: number | null; reopened: number; version: number; release_id: number | null;
};

/**
 * Every step a bug can take, and who may take it. Any other step is refused.
 * note: the person must write why, so the next person is never left guessing.
 */
export const steps: { from: Status; to: Status; need: Permission; note?: boolean; resolution?: Resolution }[] = [
  { from: 'new', to: 'confirmed', need: 'bug:sort' },
  { from: 'new', to: 'done', need: 'bug:sort', resolution: 'duplicate' },
  { from: 'new', to: 'done', need: 'bug:sort', resolution: 'not_a_bug', note: true },
  { from: 'new', to: 'done', need: 'bug:drop', resolution: 'wont_fix', note: true },
  { from: 'confirmed', to: 'done', need: 'bug:sort', resolution: 'duplicate' },
  { from: 'confirmed', to: 'done', need: 'bug:drop', resolution: 'wont_fix', note: true },
  { from: 'confirmed', to: 'fixing', need: 'bug:fix' },
  { from: 'fixing', to: 'confirmed', need: 'bug:fix', note: true },    // give it back
  { from: 'fixing', to: 'to_check', need: 'bug:fix', note: true },     // what was changed
  { from: 'to_check', to: 'done', need: 'bug:check', resolution: 'fixed' },
  { from: 'to_check', to: 'fixing', need: 'bug:check', note: true },   // still broken
  { from: 'done', to: 'confirmed', need: 'bug:check', note: true },    // it came back
];

/** The steps this person can take with this bug right now. */
export const stepsFor = (user: User, bug: Bug) => steps.filter((s) => s.from === bug.status && can(user.role, s.need) && !whyNot(user, bug, s));

function whyNot(user: User, bug: Bug, step: (typeof steps)[number]): string | null {
  if (step.need === 'bug:fix' && bug.assigned_to && bug.assigned_to !== user.id) return 'This bug belongs to another developer.';
  // Even if someone changed role in between, nobody checks their own fix.
  if (step.from === 'to_check' && bug.fixed_by === user.id) return 'Another person must check your fix.';
  return null;
}

export const code = (bug: { key: string; number: number }) => `${bug.key}-${bug.number}`;

const bugSql = `SELECT b.*, p.key FROM bugs b JOIN projects p ON p.id = b.project_id JOIN project_members m ON m.project_id = p.id AND m.user_id = $2 WHERE b.id = $1`;
/** Reads one bug, if this person may see it. A client sees only bugs they reported. */
export async function bugFor(db: Db, user: User, id: number, lock = false): Promise<Bug> {
  const bug = (await db.query(bugSql + (lock ? ' FOR UPDATE OF b' : ''), [id, user.id])).rows[0];
  if (!bug || (user.role === 'client' && bug.reported_by !== user.id)) throw notFound('Bug');
  return bug;
}
/** If someone else saved the bug after this person opened it, nothing is overwritten. */
export function sameVersion(bug: Bug, version: number) {
  if (bug.version !== version) throw conflict('Someone changed this bug a moment ago. Look at the new version, then try again.');
}

export type NewBug = {
  title: string; steps: string; expected: string; actual: string; environment: string; area: string; severity: string; releaseId?: number | null; runItemId?: number;
};
export async function createBug(db: Db, user: User, project: { id: number; key: string }, bug: NewBug) {
  if (bug.releaseId) await requireRelease(db, project.id, bug.releaseId);
  const number = (await db.query('UPDATE projects SET next_bug = next_bug + 1 WHERE id = $1 RETURNING next_bug - 1 AS number', [project.id])).rows[0].number;
  // A bad bug starts with a high priority. A lead can change it.
  const priority = bug.severity === 'critical' || bug.severity === 'high' ? 'high' : bug.severity;
  const id: number = (await db.query(
    `INSERT INTO bugs (project_id, number, title, steps, expected, actual, environment, area, severity, priority, release_id, reported_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
    [project.id, number, bug.title, bug.steps, bug.expected, bug.actual, bug.environment, bug.area, bug.severity, priority, bug.releaseId ?? null, user.id])).rows[0].id;
  if (bug.runItemId) await db.query('INSERT INTO bug_tests (bug_id, run_item_id) VALUES ($1, $2)', [id, bug.runItemId]);
  await record(db, { projectId: project.id, bugId: id, userId: user.id, action: 'bug.reported' });
  await notify(db, await members(db, project.id, ['qa_lead']), user.id, bug.severity === 'critical' ? 'critical_bug' : 'new_bug', { bug: code({ key: project.key, number }), title: bug.title }, `/bugs/${id}`);
  return { id, number, code: code({ key: project.key, number }) };
}

export async function requireRelease(db: Db, projectId: number, id: number) {
  const release = (await db.query('SELECT * FROM releases WHERE id = $1 AND project_id = $2', [id, projectId])).rows[0];
  if (!release) throw notFound('Release');
  return release;
}
export async function requireMember(db: Db, projectId: number, userId: number, roles: string[], message: string) {
  if (!(await members(db, projectId, roles)).includes(userId)) throw badRequest(message);
}

export type Move = { to: Status; resolution?: Resolution; note: string; duplicateOf?: number; assignTo?: number };
export async function moveBug(db: Db, user: User, bug: Bug, move: Move) {
  const step = steps.find((s) => s.from === bug.status && s.to === move.to && (s.resolution ?? null) === (move.resolution ?? null));
  if (!step) throw badRequest('A bug cannot take this step from where it is now.');
  if (!can(user.role, step.need)) throw forbidden('Your role cannot take this step.');
  const problem = whyNot(user, bug, step);
  if (problem) throw forbidden(problem);
  if (step.note && move.note.length < 5) throw badRequest('Write a short note, so the next person knows what happened.');

  let original: number | null = null;
  if (step.resolution === 'duplicate') {
    if (!move.duplicateOf || move.duplicateOf === bug.id) throw badRequest('Choose the bug that was reported first.');
    const other = (await db.query('SELECT id, duplicate_of FROM bugs WHERE id = $1 AND project_id = $2', [move.duplicateOf, bug.project_id])).rows[0];
    if (!other) throw notFound('Bug');
    if (other.duplicate_of) throw badRequest('That bug is a duplicate too. Choose the first one.');
    original = other.id;
  }
  let assignedTo = bug.assigned_to;
  if (step.to === 'confirmed' && step.from === 'new' && move.assignTo) {
    await requireMember(db, bug.project_id, move.assignTo, ['developer'], 'Choose a developer from this project.');
    assignedTo = move.assignTo;
  }
  if (step.from === 'confirmed' && step.to === 'fixing') assignedTo = user.id;
  if (step.from === 'fixing' && step.to === 'confirmed') assignedTo = null;
  const cameBack = (step.from === 'to_check' && step.to === 'fixing') || step.from === 'done';

  await db.query(
    `UPDATE bugs SET status = $2, resolution = $3, duplicate_of = $4, assigned_to = $5, fixed_by = $6, reopened = reopened + $7,
       done_at = CASE WHEN $2 = 'done' THEN now() END, version = version + 1, updated_at = now() WHERE id = $1`,
    [bug.id, step.to, step.resolution ?? null, original, assignedTo, step.to === 'to_check' ? user.id : cameBack ? null : bug.fixed_by, cameBack ? 1 : 0]);
  await record(db, { projectId: bug.project_id, bugId: bug.id, userId: user.id, action: 'bug.moved', data: { from: step.from, to: step.to, resolution: step.resolution, note: move.note || undefined } });

  const tell = (people: (number | null)[], kind: string) => notify(db, people, user.id, kind, { bug: code(bug), title: bug.title }, `/bugs/${bug.id}`);
  if (step.from === 'new' && step.to === 'confirmed') await tell([assignedTo], 'given_to_you');
  if (step.to === 'to_check') {
    // The tester who found it checks it. If a client or a developer reported it, the QA lead does.
    const checkers = await members(db, bug.project_id, ['tester', 'qa_lead']);
    await tell(checkers.includes(bug.reported_by) ? [bug.reported_by] : await members(db, bug.project_id, ['qa_lead']), 'ready_to_check');
  }
  if (step.from === 'to_check' && step.to === 'fixing') await tell([bug.assigned_to], 'still_broken');
  if (step.from === 'done') await tell([bug.assigned_to, ...(await members(db, bug.project_id, ['qa_lead']))], 'came_back');
  if (step.to === 'done') await tell([bug.reported_by, bug.assigned_to], step.resolution === 'fixed' ? 'fixed' : 'closed');
}
