import { Router } from 'express';
import { z } from 'zod';
import { rules } from '../config';
import { inTransaction, pool } from '../db';
import { badRequest, forbidden, notFound } from '../errors';
import { allow, currentUser, projectOf, type User } from '../middleware';
import { can } from '../permissions';
import { bugFor, code, createBug, moveBug, requireMember, requireRelease, sameVersion, stepsFor, type Bug } from '../services/bugs';
import { pictureType } from '../services/pictures';
import { notify, record } from '../services/records';
import { mostSimilar } from '../services/similar';
import * as v from '../validation';

export const bugs = Router();

/** The steps this person can take now. The page uses them for its buttons and for dragging. */
const openSteps = (user: User, bug: Bug) => stepsFor(user, bug).map(({ to, resolution, note }) => ({ to, resolution, note: !!note }));

const list = `SELECT b.id, b.number, b.title, b.severity, b.priority, b.status, b.resolution, b.area, b.release_id, b.assigned_to, b.fixed_by, b.reported_by, b.reopened, b.version, b.created_at, b.updated_at, b.done_at,
    a.full_name AS assigned_name, r.full_name AS reported_name, l.name AS release_name,
    (SELECT count(*)::int FROM bug_comments c WHERE c.bug_id = b.id) AS comments
  FROM bugs b JOIN users r ON r.id = b.reported_by LEFT JOIN users a ON a.id = b.assigned_to LEFT JOIN releases l ON l.id = b.release_id`;

bugs.get('/projects/:projectId/bugs', allow('team:see'), async (req, res) => {
  const project = await projectOf(req);
  const user = currentUser(req);
  const rows = (await pool.query(`${list} WHERE b.project_id = $1
    ORDER BY array_position(ARRAY['critical','high','medium','low'], b.severity), array_position(ARRAY['high','medium','low'], b.priority), b.number`, [project.id])).rows;
  res.json(rows.map((b) => ({ ...b, steps_open: openSteps(user, b) })));
});
/** The client's own reports. No names of the team and no inside details. */
bugs.get('/projects/:projectId/my-bugs', allow('project:open'), async (req, res) => {
  const project = await projectOf(req);
  res.json((await pool.query('SELECT id, number, title, severity, status, resolution, created_at, updated_at FROM bugs WHERE project_id = $1 AND reported_by = $2 ORDER BY number DESC', [project.id, currentUser(req).id])).rows);
});
/** "Is this already reported?" Asked while someone types the title. */
bugs.post('/projects/:projectId/similar', allow('team:see'), async (req, res) => {
  const project = await projectOf(req);
  const { title } = z.object({ title: z.string().max(200) }).parse(req.body);
  const all = (await pool.query('SELECT id, number, title, status, severity, resolution FROM bugs WHERE project_id = $1 AND duplicate_of IS NULL', [project.id])).rows;
  res.json(mostSimilar(title, all));
});

const newBug = z.object({
  title: v.title, steps: v.longText, expected: v.longText, actual: v.longText, environment: v.shortText, area: v.shortText,
  severity: v.severity, releaseId: v.id.nullish(),
});
bugs.post('/projects/:projectId/bugs', allow('bug:report'), async (req, res) => {
  const project = await projectOf(req);
  const body = newBug.parse(req.body);
  res.status(201).json(await inTransaction((db) => createBug(db, currentUser(req), project, body)));
});

bugs.get('/bugs/:id', allow('project:open'), async (req, res) => {
  const user = currentUser(req);
  const bug = await bugFor(pool, user, v.id.parse(req.params.id));
  const team = can(user.role, 'team:see');
  const full = (await pool.query(`${list} WHERE b.id = $1`, [bug.id])).rows[0];
  const text = (await pool.query(`SELECT steps, expected, actual, environment, fixed_by, duplicate_of,
     (SELECT p.key || '-' || o.number || ' ' || o.title FROM bugs o JOIN projects p ON p.id = o.project_id WHERE o.id = bugs.duplicate_of) AS duplicate_title FROM bugs WHERE id = $1`, [bug.id])).rows[0];
  const comments = (await pool.query(
    `SELECT c.id, c.body, c.for_client, c.created_at, u.full_name, u.role FROM bug_comments c JOIN users u ON u.id = c.user_id WHERE c.bug_id = $1 AND (c.for_client OR $2) ORDER BY c.id`, [bug.id, team])).rows;
  const pictures = (await pool.query('SELECT p.id, p.name, p.marks, p.added_by, u.full_name FROM bug_pictures p JOIN users u ON u.id = p.added_by WHERE p.bug_id = $1 ORDER BY p.id', [bug.id])).rows;
  if (!team) {
    const { id, number, title, severity, status, resolution, area, reported_name, created_at, version } = full;
    return void res.json({ id, key: bug.key, number, title, severity, status, resolution, area, reported_name, created_at, version, ...text, fixed_by: null, duplicate_of: null, duplicate_title: null, comments, pictures, steps_open: [], tests: [], history: [], can_edit: false });
  }
  const tests = (await pool.query(
    `SELECT i.id, i.run_id, i.case_id, i.title, i.result, r.name AS run_name, c.number FROM bug_tests t JOIN run_items i ON i.id = t.run_item_id JOIN test_runs r ON r.id = i.run_id JOIN test_cases c ON c.id = i.case_id WHERE t.bug_id = $1 ORDER BY i.id`, [bug.id])).rows;
  const history = (await pool.query('SELECT h.id, h.action, h.data, h.created_at, u.full_name FROM history h LEFT JOIN users u ON u.id = h.user_id WHERE h.bug_id = $1 ORDER BY h.id DESC', [bug.id])).rows;
  res.json({
    ...full, ...text, key: bug.key, comments, pictures, tests, history,
    steps_open: openSteps(user, bug),
    can_edit: can(user.role, 'bug:sort') || bug.reported_by === user.id,
  });
});

bugs.post('/bugs/:id/move', allow('team:see'), async (req, res) => {
  const body = z.object({
    to: z.enum(['new', 'confirmed', 'fixing', 'to_check', 'done']), resolution: z.enum(['fixed', 'duplicate', 'not_a_bug', 'wont_fix']).optional(),
    note: v.note, duplicateOf: v.id.optional(), assignTo: v.id.optional(), version: z.number().int(),
  }).parse(req.body);
  await inTransaction(async (db) => {
    const user = currentUser(req);
    const bug = await bugFor(db, user, v.id.parse(req.params.id), true);
    sameVersion(bug, body.version);
    await moveBug(db, user, bug, body);
  });
  res.json({ ok: true });
});

const change = newBug.omit({ releaseId: true }).partial().extend({ priority: v.priority.optional(), assignedTo: v.id.nullable().optional(), releaseId: v.id.nullable().optional(), version: z.number().int() });
const columns = { title: 'title', steps: 'steps', expected: 'expected', actual: 'actual', environment: 'environment', area: 'area', severity: 'severity', priority: 'priority', assignedTo: 'assigned_to', releaseId: 'release_id' } as const;
bugs.patch('/bugs/:id', allow('team:see'), async (req, res) => {
  const sent = req.body as Record<string, unknown>;
  const { version, ...body } = change.parse(sent);
  await inTransaction(async (db) => {
    const user = currentUser(req);
    const bug = await bugFor(db, user, v.id.parse(req.params.id), true);
    const lead = can(user.role, 'bug:sort');
    if (!lead && bug.reported_by !== user.id) throw forbidden('Only the person who reported this bug or a lead can change it.');
    if (!lead && ['priority', 'assignedTo', 'releaseId'].some((name) => name in sent)) throw forbidden('A lead sets the priority, the release and the developer.');
    sameVersion(bug, version);
    if (body.assignedTo) await requireMember(db, bug.project_id, body.assignedTo, ['developer'], 'Choose a developer from this project.');
    if (body.assignedTo === null && bug.status === 'fixing') throw badRequest('Someone is fixing this bug now. Choose another developer instead.');
    if (body.releaseId) await requireRelease(db, bug.project_id, body.releaseId);
    const old = bug as unknown as Record<string, unknown>;
    const names = (Object.keys(columns) as (keyof typeof columns)[]).filter((name) => name in sent && body[name] !== old[columns[name]]);
    if (!names.length) return;
    await db.query(`UPDATE bugs SET ${names.map((n, i) => `${columns[n]} = $${i + 2}`).join(', ')}, version = version + 1, updated_at = now() WHERE id = $1`, [bug.id, ...names.map((n) => body[n])]);
    // The history keeps names, not ids, so it can still be read years later.
    const label = async (n: string, value: unknown) => {
      if (!value) return '';
      if (n === 'assignedTo') return (await db.query('SELECT full_name FROM users WHERE id = $1', [value])).rows[0].full_name;
      if (n === 'releaseId') return (await db.query('SELECT name FROM releases WHERE id = $1', [value])).rows[0].name;
      return String(value).slice(0, 200);
    };
    for (const n of names) await record(db, { projectId: bug.project_id, bugId: bug.id, userId: user.id, action: 'bug.changed', data: { field: columns[n], from: await label(n, old[columns[n]]), to: await label(n, body[n]) } });
    if (body.assignedTo && names.includes('assignedTo')) await notify(db, [body.assignedTo], user.id, 'given_to_you', { bug: code(bug), title: body.title ?? bug.title }, `/bugs/${bug.id}`);
  });
  res.json({ ok: true });
});

bugs.post('/bugs/:id/comments', allow('project:open'), async (req, res) => {
  const body = z.object({ body: z.string().trim().min(1, 'Write a comment first.').max(2000), forClient: z.boolean().default(false) }).parse(req.body);
  await inTransaction(async (db) => {
    const user = currentUser(req);
    const bug = await bugFor(db, user, v.id.parse(req.params.id));
    const forClient = body.forClient || user.role === 'client';
    await db.query('INSERT INTO bug_comments (bug_id, user_id, body, for_client) VALUES ($1, $2, $3, $4)', [bug.id, user.id, body.body, forClient]);
    // Everyone who works on this bug or talked about it. A client hears only about comments meant for them.
    const people = (await db.query(
      `SELECT DISTINCT u.id FROM users u JOIN project_members m ON m.user_id = u.id AND m.project_id = $4
       WHERE (u.id IN ($1, $2) OR u.id IN (SELECT user_id FROM bug_comments WHERE bug_id = $3)) AND (u.role <> 'client' OR $5)`, [bug.reported_by, bug.assigned_to, bug.id, bug.project_id, forClient])).rows.map((r) => r.id);
    await notify(db, people, user.id, 'comment', { bug: code(bug), name: user.full_name }, `/bugs/${bug.id}`);
  });
  res.status(201).json({ ok: true });
});

const mark = z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100), w: z.number().min(0).max(100), h: z.number().min(0).max(100) });
bugs.post('/bugs/:id/pictures', allow('project:open'), async (req, res) => {
  const body = z.object({ name: z.string().trim().min(1).max(120), data: z.string().min(1).max(3_000_000), marks: z.array(mark).max(20).default([]) }).parse(req.body);
  const type = pictureType(body.data);
  const id = await inTransaction(async (db) => {
    const user = currentUser(req);
    const bug = await bugFor(db, user, v.id.parse(req.params.id), true);
    if ((await db.query('SELECT count(*)::int AS n FROM bug_pictures WHERE bug_id = $1', [bug.id])).rows[0].n >= rules.picturesPerBug) throw badRequest('One bug can have up to 6 pictures.');
    const saved = (await db.query(`INSERT INTO bug_pictures (bug_id, name, type, data, marks, added_by) VALUES ($1, $2, $3, decode($4, 'base64'), $5, $6) RETURNING id`,
      [bug.id, body.name, type, body.data, JSON.stringify(body.marks), user.id])).rows[0].id;
    await record(db, { projectId: bug.project_id, bugId: bug.id, userId: user.id, action: 'picture.added', data: { name: body.name } });
    return saved;
  });
  res.status(201).json({ id });
});
/** Pictures are private too: the same rule as the bug they belong to. */
async function pictureFor(req: Parameters<typeof currentUser>[0]) {
  const picture = (await pool.query(`SELECT id, bug_id, name, type, added_by, translate(encode(data, 'base64'), E'\\n', '') AS data FROM bug_pictures WHERE id = $1`, [v.id.parse(req.params.id)])).rows[0];
  if (!picture) throw notFound('Picture');
  const bug = await bugFor(pool, currentUser(req), picture.bug_id);
  return { picture, bug };
}
bugs.get('/pictures/:id', allow('project:open'), async (req, res) => {
  const { picture } = await pictureFor(req);
  res.json({ type: picture.type, data: picture.data });
});
bugs.delete('/pictures/:id', allow('project:open'), async (req, res) => {
  const { picture, bug } = await pictureFor(req);
  const user = currentUser(req);
  if (picture.added_by !== user.id && !can(user.role, 'bug:sort')) throw forbidden('Only the person who added this picture or a lead can remove it.');
  await inTransaction(async (db) => {
    await db.query('DELETE FROM bug_pictures WHERE id = $1', [picture.id]);
    await record(db, { projectId: bug.project_id, bugId: bug.id, userId: user.id, action: 'picture.removed', data: { name: picture.name } });
  });
  res.json({ ok: true });
});
