import { Router } from 'express';
import { z } from 'zod';
import { inTransaction, pool, type Db } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { allow, currentUser, projectOf, type User } from '../middleware';
import { can } from '../permissions';
import { createBug } from '../services/bugs';
import { members, notify, record } from '../services/records';
import { importResults, startRun } from '../services/tests';
import * as v from '../validation';

export const tests = Router();

// ---- Requirements -------------------------------------------------------------------------
tests.get('/projects/:projectId/needs', allow('team:see'), async (req, res) => {
  const project = await projectOf(req);
  res.json((await pool.query('SELECT id, number, title FROM requirements WHERE project_id = $1 ORDER BY number', [project.id])).rows);
});
tests.post('/projects/:projectId/needs', allow('need:write'), async (req, res) => {
  const project = await projectOf(req);
  const { title } = z.object({ title: v.title }).parse(req.body);
  await inTransaction(async (db) => {
    await db.query(`WITH n AS (UPDATE projects SET next_need = next_need + 1 WHERE id = $1 RETURNING next_need - 1 AS number)
      INSERT INTO requirements (project_id, number, title) SELECT $1, number, $2 FROM n`, [project.id, title]);
    await record(db, { projectId: project.id, userId: currentUser(req).id, action: 'need.added', data: { title } });
  });
  res.status(201).json({ ok: true });
});

// ---- Test cases ---------------------------------------------------------------------------
const caseBody = z.object({
  title: v.title, area: z.string().trim().min(2, 'Write which part of the app this tests.').max(60), priority: v.priority, beforeStart: v.longText,
  steps: z.array(z.object({ action: z.string().trim().min(2, 'Every step needs an action.').max(500), expected: z.string().trim().max(500).default('') })).min(1, 'Add at least one step.').max(40),
  automationKey: z.string().trim().max(300).transform((s) => s || null).nullable().default(null), needIds: z.array(v.id).max(50).default([]),
});
async function linkNeeds(db: Db, projectId: number, caseId: number, needIds: number[]) {
  await db.query('DELETE FROM case_requirements WHERE case_id = $1', [caseId]);
  const saved = await db.query('INSERT INTO case_requirements (case_id, requirement_id) SELECT $1, id FROM requirements WHERE project_id = $2 AND id = ANY($3)', [caseId, projectId, needIds]);
  if (saved.rowCount !== new Set(needIds).size) throw notFound('Requirement');
}
async function caseFor(db: Db, user: User, id: number, lock = false) {
  const found = (await db.query(`SELECT c.*, p.key FROM test_cases c JOIN projects p ON p.id = c.project_id JOIN project_members m ON m.project_id = c.project_id AND m.user_id = $2 WHERE c.id = $1${lock ? ' FOR UPDATE OF c' : ''}`, [id, user.id])).rows[0];
  if (!found) throw notFound('Test case');
  return found;
}

tests.get('/projects/:projectId/cases', allow('team:see'), async (req, res) => {
  const project = await projectOf(req);
  res.json((await pool.query(
    `SELECT c.id, c.number, c.title, c.area, c.priority, c.status, c.automation_key IS NOT NULL AS automated, jsonb_array_length(c.steps) AS steps,
       (SELECT i.result FROM run_items i WHERE i.case_id = c.id AND i.result <> 'untested' ORDER BY i.done_at DESC, i.id DESC LIMIT 1) AS last_result
     FROM test_cases c WHERE c.project_id = $1 ORDER BY c.area, c.number`, [project.id])).rows);
});
tests.post('/projects/:projectId/cases', allow('case:write'), async (req, res) => {
  const project = await projectOf(req);
  const body = caseBody.parse(req.body);
  const saved = await inTransaction(async (db) => {
    const user = currentUser(req);
    const number = (await db.query('UPDATE projects SET next_case = next_case + 1 WHERE id = $1 RETURNING next_case - 1 AS number', [project.id])).rows[0].number;
    const id = (await db.query('INSERT INTO test_cases (project_id, number, title, area, priority, before_start, steps, automation_key, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id',
      [project.id, number, body.title, body.area, body.priority, body.beforeStart, JSON.stringify(body.steps), body.automationKey, user.id])).rows[0].id;
    await linkNeeds(db, project.id, id, body.needIds);
    await record(db, { projectId: project.id, userId: user.id, action: 'case.written', data: { case: `${project.key}-T${number}`, title: body.title } });
    await notify(db, await members(db, project.id, ['qa_lead']), user.id, 'case_to_approve', { case: `${project.key}-T${number}`, title: body.title }, `/cases/${id}`);
    return { id, number };
  });
  res.status(201).json(saved);
});
tests.get('/cases/:id', allow('team:see'), async (req, res) => {
  const found = await caseFor(pool, currentUser(req), v.id.parse(req.params.id));
  const needs = (await pool.query('SELECT q.id, q.number, q.title FROM requirements q JOIN case_requirements l ON l.requirement_id = q.id WHERE l.case_id = $1 ORDER BY q.number', [found.id])).rows;
  const results = (await pool.query(
    `SELECT i.id, i.run_id, i.result, i.note, i.done_at, r.name AS run_name, r.source, u.full_name FROM run_items i JOIN test_runs r ON r.id = i.run_id LEFT JOIN users u ON u.id = i.done_by
     WHERE i.case_id = $1 AND i.result <> 'untested' ORDER BY i.done_at DESC, i.id DESC LIMIT 20`, [found.id])).rows;
  const author = (await pool.query('SELECT full_name FROM users WHERE id = $1', [found.created_by])).rows[0].full_name;
  res.json({ ...found, needs, results, author });
});
/** A changed test case goes back to "draft", so a lead looks at it again before it is used. */
tests.patch('/cases/:id', allow('case:write'), async (req, res) => {
  const body = caseBody.extend({ version: z.number().int() }).parse(req.body);
  await inTransaction(async (db) => {
    const user = currentUser(req);
    const old = await caseFor(db, user, v.id.parse(req.params.id), true);
    if (old.version !== body.version) throw conflict('Someone changed this test case a moment ago. Look at the new version, then try again.');
    const status = can(user.role, 'case:approve') && old.status === 'ready' ? 'ready' : 'draft';
    await db.query('UPDATE test_cases SET title = $2, area = $3, priority = $4, before_start = $5, steps = $6, automation_key = $7, status = $8, version = version + 1, updated_at = now() WHERE id = $1',
      [old.id, body.title, body.area, body.priority, body.beforeStart, JSON.stringify(body.steps), body.automationKey, status]);
    await linkNeeds(db, old.project_id, old.id, body.needIds);
    await record(db, { projectId: old.project_id, userId: user.id, action: 'case.changed', data: { case: `${old.key}-T${old.number}`, title: body.title } });
    if (status === 'draft') await notify(db, await members(db, old.project_id, ['qa_lead']), user.id, 'case_to_approve', { case: `${old.key}-T${old.number}`, title: body.title }, `/cases/${old.id}`);
  });
  res.json({ ok: true });
});
tests.post('/cases/:id/status', allow('case:approve'), async (req, res) => {
  const { status } = z.object({ status: z.enum(['draft', 'ready', 'retired']) }).parse(req.body);
  await inTransaction(async (db) => {
    const user = currentUser(req);
    const old = await caseFor(db, user, v.id.parse(req.params.id), true);
    await db.query('UPDATE test_cases SET status = $2, version = version + 1, updated_at = now() WHERE id = $1', [old.id, status]);
    await record(db, { projectId: old.project_id, userId: user.id, action: 'case.status', data: { case: `${old.key}-T${old.number}`, title: old.title, to: status } });
  });
  res.json({ ok: true });
});

// ---- Test runs ----------------------------------------------------------------------------
tests.get('/projects/:projectId/runs', allow('team:see'), async (req, res) => {
  const project = await projectOf(req);
  res.json((await pool.query(
    `SELECT r.id, r.name, r.environment, r.source, r.status, r.created_at, r.closed_at, l.name AS release_name, count(i.id)::int AS total,
       count(*) FILTER (WHERE i.result = 'passed')::int AS passed, count(*) FILTER (WHERE i.result = 'failed')::int AS failed,
       count(*) FILTER (WHERE i.result = 'blocked')::int AS blocked, count(*) FILTER (WHERE i.result = 'skipped')::int AS skipped, count(*) FILTER (WHERE i.result = 'untested')::int AS untested
     FROM test_runs r JOIN releases l ON l.id = r.release_id LEFT JOIN run_items i ON i.run_id = r.id WHERE r.project_id = $1 GROUP BY r.id, l.name ORDER BY r.id DESC`, [project.id])).rows);
});
tests.post('/projects/:projectId/runs', allow('run:manage'), async (req, res) => {
  const project = await projectOf(req);
  const body = z.object({
    name: z.string().trim().min(3, 'Give the run a name.').max(100), environment: v.shortText, releaseId: v.id,
    caseIds: z.array(v.id).min(1, 'Choose at least one test case.').max(500), testerIds: z.array(v.id).min(1, 'Choose at least one tester.').max(50),
  }).parse(req.body);
  res.status(201).json(await inTransaction((db) => startRun(db, currentUser(req), project, body)));
});
tests.get('/runs/:id', allow('team:see'), async (req, res) => {
  const run = (await pool.query(
    `SELECT r.*, l.name AS release_name, p.key, u.full_name AS created_name FROM test_runs r JOIN projects p ON p.id = r.project_id JOIN releases l ON l.id = r.release_id
     JOIN project_members m ON m.project_id = r.project_id AND m.user_id = $2 LEFT JOIN users u ON u.id = r.created_by WHERE r.id = $1`, [v.id.parse(req.params.id), currentUser(req).id])).rows[0];
  if (!run) throw notFound('Test run');
  const items = (await pool.query(
    `SELECT i.*, c.number, c.area, a.full_name AS assigned_name, d.full_name AS done_name,
       coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'number', b.number, 'title', b.title, 'status', b.status) ORDER BY b.id) FROM bug_tests t JOIN bugs b ON b.id = t.bug_id WHERE t.run_item_id = i.id), '[]') AS bugs
     FROM run_items i JOIN test_cases c ON c.id = i.case_id LEFT JOIN users a ON a.id = i.assigned_to LEFT JOIN users d ON d.id = i.done_by WHERE i.run_id = $1 ORDER BY i.id`, [run.id])).rows;
  res.json({ ...run, items });
});
tests.post('/runs/:id/close', allow('run:manage'), async (req, res) => {
  await inTransaction(async (db) => {
    const user = currentUser(req);
    const run = (await db.query(`UPDATE test_runs r SET status = 'closed', closed_at = now() FROM project_members m WHERE r.id = $1 AND r.status = 'open' AND m.project_id = r.project_id AND m.user_id = $2 RETURNING r.project_id, r.name`, [v.id.parse(req.params.id), user.id])).rows[0];
    if (!run) throw notFound('Open test run');
    await record(db, { projectId: run.project_id, userId: user.id, action: 'run.closed', data: { name: run.name } });
  });
  res.json({ ok: true });
});

/**
 * Saves the result of one test. For a failed test the same request can also report the bug,
 * with the steps already copied, or point to a bug that is already there.
 */
tests.post('/run-items/:id/result', allow('run:test'), async (req, res) => {
  const body = z.object({
    result: z.enum(['passed', 'failed', 'blocked', 'skipped']), note: v.note, sameAs: v.id.optional(),
    bug: z.object({ title: v.title, severity: v.severity }).optional(),
  }).parse(req.body);
  if (body.result !== 'passed' && body.note.length < 5) throw badRequest('Write what happened, so the next person knows.');
  if (body.result !== 'failed' && (body.bug || body.sameAs)) throw badRequest('Only a failed test can have a bug.');
  const saved = await inTransaction(async (db) => {
    const user = currentUser(req);
    const item = (await db.query(
      `SELECT i.*, r.status AS run_status, r.project_id, r.release_id, r.environment, p.key, c.area FROM run_items i JOIN test_runs r ON r.id = i.run_id JOIN projects p ON p.id = r.project_id JOIN test_cases c ON c.id = i.case_id
       JOIN project_members m ON m.project_id = r.project_id AND m.user_id = $2 WHERE i.id = $1 FOR UPDATE OF i`, [v.id.parse(req.params.id), user.id])).rows[0];
    if (!item) throw notFound('Test');
    if (item.run_status !== 'open') throw conflict('This test run is closed.');
    if (item.assigned_to && item.assigned_to !== user.id && !can(user.role, 'run:manage')) throw forbidden('This test belongs to another tester.');
    await db.query('UPDATE run_items SET result = $2, note = $3, done_by = $4, done_at = now() WHERE id = $1', [item.id, body.result, body.note, user.id]);
    await record(db, { projectId: item.project_id, userId: user.id, action: 'test.done', data: { title: item.title, result: body.result } });
    if (body.sameAs) {
      const other = (await db.query('SELECT id, number FROM bugs WHERE id = $1 AND project_id = $2', [body.sameAs, item.project_id])).rows[0];
      if (!other) throw notFound('Bug');
      await db.query('INSERT INTO bug_tests (bug_id, run_item_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [other.id, item.id]);
      await record(db, { projectId: item.project_id, bugId: other.id, userId: user.id, action: 'test.linked', data: { title: item.title } });
      return { id: other.id, code: `${item.key}-${other.number}` };
    }
    if (!body.bug) return null;
    const list = item.steps as { action: string; expected: string }[];
    return createBug(db, user, { id: item.project_id, key: item.key }, {
      ...body.bug, actual: body.note, environment: item.environment, area: item.area, releaseId: item.release_id, runItemId: item.id,
      steps: [item.before_start, ...list.map((s, i) => `${i + 1}. ${s.action}`)].filter(Boolean).join('\n'),
      expected: list.filter((s) => s.expected).map((s) => s.expected).join('\n'),
    });
  });
  res.json({ bug: saved });
});

tests.post('/projects/:projectId/results', allow('run:manage'), async (req, res) => {
  const project = await projectOf(req);
  const body = z.object({ xml: z.string().min(1), name: z.string().trim().min(3, 'Give the run a name.').max(100), environment: v.shortText, releaseId: v.id }).parse(req.body);
  res.status(201).json(await inTransaction((db) => importResults(db, currentUser(req).id, project, body)));
});
