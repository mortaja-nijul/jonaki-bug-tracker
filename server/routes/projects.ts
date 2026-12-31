import { Router } from 'express';
import { z } from 'zod';
import { rules } from '../config';
import { inTransaction, pool } from '../db';
import { badRequest, notFound } from '../errors';
import { allow, currentUser, projectOf } from '../middleware';
import { can } from '../permissions';
import { members, notify, record } from '../services/records';
import { coverage, releaseCheck } from '../services/release';
import * as v from '../validation';

export const projects = Router();

projects.get('/projects/:projectId/team', allow('team:see'), async (req, res) => {
  const project = await projectOf(req);
  res.json((await pool.query('SELECT u.id, u.full_name, u.role FROM users u JOIN project_members m ON m.user_id = u.id WHERE m.project_id = $1 AND u.is_active ORDER BY u.full_name', [project.id])).rows);
});

/** What is waiting for this person. Each role gets only the lists it can act on. */
projects.get('/projects/:projectId/work', allow('team:see'), async (req, res) => {
  const project = await projectOf(req);
  const user = currentUser(req);
  const bugs = async (where: string, ...values: unknown[]) => (await pool.query(
    `SELECT b.id, b.number, b.title, b.severity, b.priority, b.status, b.updated_at, u.full_name AS assigned_name FROM bugs b LEFT JOIN users u ON u.id = b.assigned_to WHERE b.project_id = $1 AND ${where}
     ORDER BY array_position(ARRAY['high','medium','low'], b.priority), array_position(ARRAY['critical','high','medium','low'], b.severity), b.number`, [project.id, ...values])).rows;
  const work: Record<string, unknown> = {};
  if (can(user.role, 'bug:sort')) work.to_sort = await bugs(`b.status = 'new'`);
  if (can(user.role, 'bug:check')) work.to_check = await bugs(`b.status = 'to_check' AND b.fixed_by IS DISTINCT FROM $2`, user.id);
  if (can(user.role, 'bug:fix')) {
    work.fixing = await bugs(`b.status = 'fixing' AND b.assigned_to = $2`, user.id);
    work.next = await bugs(`b.status = 'confirmed' AND b.assigned_to = $2`, user.id);
    work.free = await bugs(`b.status = 'confirmed' AND b.assigned_to IS NULL`);
  }
  if (can(user.role, 'release:manage')) work.forgotten = await bugs(`b.status <> 'done' AND b.updated_at < now() - make_interval(days => $2)`, rules.staleDays);
  if (can(user.role, 'run:test')) work.my_tests = (await pool.query(
    `SELECT i.id, i.run_id, i.title, c.number, r.name AS run_name FROM run_items i JOIN test_runs r ON r.id = i.run_id JOIN test_cases c ON c.id = i.case_id
     WHERE r.project_id = $1 AND r.status = 'open' AND i.assigned_to = $2 AND i.result = 'untested' ORDER BY i.id`, [project.id, user.id])).rows;
  if (can(user.role, 'case:approve')) work.drafts = (await pool.query(`SELECT id, number, title, area FROM test_cases WHERE project_id = $1 AND status = 'draft' ORDER BY number`, [project.id])).rows;
  // The night sky at the top of the page: one light for each open bug.
  work.lights = (await pool.query(`SELECT id, number, title, severity FROM bugs WHERE project_id = $1 AND status <> 'done' ORDER BY id`, [project.id])).rows;
  res.json(work);
});

// ---- Releases -----------------------------------------------------------------------------
const releaseSql = `SELECT l.id, l.name, l.due_on, l.min_pass, l.status, l.decided_at, l.decision_note, u.full_name AS decided_name FROM releases l LEFT JOIN users u ON u.id = l.decided_by`;
projects.get('/projects/:projectId/releases', allow('team:see'), async (req, res) => {
  const project = await projectOf(req);
  res.json((await pool.query(`${releaseSql} WHERE l.project_id = $1 ORDER BY l.due_on DESC, l.id DESC`, [project.id])).rows);
});
projects.post('/projects/:projectId/releases', allow('release:manage'), async (req, res) => {
  const project = await projectOf(req);
  const body = z.object({ name: z.string().trim().min(1, 'Give the release a name.').max(40), dueOn: v.day, minPass: z.number().int().min(0).max(100).default(95) }).parse(req.body);
  await inTransaction(async (db) => {
    await db.query('INSERT INTO releases (project_id, name, due_on, min_pass) VALUES ($1, $2, $3, $4)', [project.id, body.name, body.dueOn, body.minPass]);
    await record(db, { projectId: project.id, userId: currentUser(req).id, action: 'release.added', data: { name: body.name } });
  });
  res.status(201).json({ ok: true });
});
async function releaseOf(projectId: number, id: number) {
  const release = (await pool.query(`${releaseSql} WHERE l.id = $1 AND l.project_id = $2`, [id, projectId])).rows[0];
  if (!release) throw notFound('Release');
  return release;
}
projects.get('/projects/:projectId/releases/:id/check', allow('team:see'), async (req, res) => {
  const project = await projectOf(req);
  const release = await releaseOf(project.id, v.id.parse(req.params.id));
  res.json({ release, ...(await releaseCheck(pool, project, release)) });
});
projects.get('/projects/:projectId/releases/:id/coverage', allow('team:see'), async (req, res) => {
  const project = await projectOf(req);
  const release = await releaseOf(project.id, v.id.parse(req.params.id));
  res.json(await coverage(pool, project.id, release.id));
});
/** The project manager decides. Going out with red checks is possible, but only with a written reason that stays in the history. */
projects.post('/projects/:projectId/releases/:id/decide', allow('release:manage'), async (req, res) => {
  const project = await projectOf(req);
  const { note } = z.object({ note: v.note }).parse(req.body);
  await inTransaction(async (db) => {
    const user = currentUser(req);
    const release = (await db.query('SELECT * FROM releases WHERE id = $1 AND project_id = $2 FOR UPDATE', [v.id.parse(req.params.id), project.id])).rows[0];
    if (!release) throw notFound('Release');
    if (release.status === 'released') throw badRequest('This release is already out.');
    const { ready, checks } = await releaseCheck(db, project, release);
    if (!ready && note.length < 10) throw badRequest('Not all checks are green. Write why you release anyway.');
    await db.query(`UPDATE releases SET status = 'released', decided_by = $2, decided_at = now(), decision_note = $3 WHERE id = $1`, [release.id, user.id, note]);
    await record(db, { projectId: project.id, userId: user.id, action: 'release.out', data: { name: release.name, ready, failed: checks.filter((c) => !c.ok).map((c) => c.rule), note } });
    await notify(db, await members(db, project.id, ['qa_lead', 'tester', 'developer', 'client']), user.id, 'release_out', { name: release.name }, '/');
  });
  res.json({ ok: true });
});

/** The client's page: simple answers, no inside talk. */
projects.get('/projects/:projectId/progress', allow('progress:see'), async (req, res) => {
  const project = await projectOf(req);
  const releases = (await pool.query(`${releaseSql} WHERE l.project_id = $1 ORDER BY l.due_on DESC, l.id DESC`, [project.id])).rows;
  const answer = [];
  for (const r of releases) {
    const check = await releaseCheck(pool, project, r);
    const fixed = (await pool.query(`SELECT count(*)::int AS n FROM bugs WHERE project_id = $1 AND release_id = $2 AND resolution = 'fixed'`, [project.id, r.id])).rows[0].n;
    const serious = check.checks.find((c) => c.rule === 'no_serious')!.value;
    answer.push({ id: r.id, name: r.name, due_on: r.due_on, status: r.status, decided_at: r.decided_at, tests: check.tests, open_bugs: check.open_bugs, serious, fixed, ready: check.ready });
  }
  res.json({ project, releases: answer });
});
