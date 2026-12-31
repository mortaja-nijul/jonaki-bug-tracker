import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { inTransaction, pool } from '../db';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { allow, currentUser } from '../middleware';
import { roles } from '../permissions';
import { record } from '../services/records';
import * as v from '../validation';
import { hash } from './auth';

export const admin = Router();
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

// ---- People -------------------------------------------------------------------------------
admin.get('/admin/people', allow('people:manage'), async (_req, res) => {
  res.json((await pool.query(
    `SELECT u.id, u.full_name, u.email, u.role, u.is_active, u.is_demo, coalesce(array_agg(p.key ORDER BY p.key) FILTER (WHERE p.id IS NOT NULL), '{}') AS projects
     FROM users u LEFT JOIN project_members m ON m.user_id = u.id LEFT JOIN projects p ON p.id = m.project_id GROUP BY u.id ORDER BY u.id`)).rows);
});
admin.post('/admin/people', allow('people:manage'), async (req, res) => {
  const body = z.object({ fullName: v.fullName, email: v.email, role: z.enum(roles), password: v.newPassword }).parse(req.body);
  await inTransaction(async (db) => {
    const saved = await db.query('INSERT INTO users (full_name, email, role, password_hash) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING id', [body.fullName, body.email, body.role, await hash(body.password)]);
    if (!saved.rowCount) throw conflict('This email already has a login.');
    await record(db, { userId: currentUser(req).id, action: 'person.added', data: { name: body.fullName, role: body.role } });
  });
  res.status(201).json({ ok: true });
});
admin.patch('/admin/people/:id', allow('people:manage'), async (req, res) => {
  const body = z.object({ role: z.enum(roles).optional(), isActive: z.boolean().optional() }).parse(req.body);
  await inTransaction(async (db) => {
    const me = currentUser(req);
    const person = (await db.query('SELECT id, full_name, role, is_active, is_demo FROM users WHERE id = $1 FOR UPDATE', [v.id.parse(req.params.id)])).rows[0];
    if (!person) throw notFound('Person');
    if (person.id === me.id) throw badRequest('You cannot change your own login.');
    if (person.is_demo) throw forbidden('Demo logins cannot be changed.');
    const role = body.role ?? person.role, active = body.isActive ?? person.is_active;
    // Work in progress must not be left with someone who can no longer do it.
    if (person.role === 'developer' && (role !== 'developer' || !active) && (await db.query(`SELECT 1 FROM bugs WHERE assigned_to = $1 AND status <> 'done' LIMIT 1`, [person.id])).rowCount) {
      throw conflict('This developer still has open bugs. Give them to someone else first.');
    }
    await db.query('UPDATE users SET role = $2, is_active = $3 WHERE id = $1', [person.id, role, active]);
    await record(db, { userId: me.id, action: 'person.changed', data: { name: person.full_name, role, active } });
  });
  res.json({ ok: true });
});

// ---- Projects -----------------------------------------------------------------------------
admin.get('/admin/projects', allow('project:manage'), async (_req, res) => {
  res.json((await pool.query(
    `SELECT p.id, p.key, p.name, p.description, p.token_hash IS NOT NULL AS has_token, coalesce(array_agg(m.user_id ORDER BY m.user_id) FILTER (WHERE m.user_id IS NOT NULL), '{}') AS member_ids
     FROM projects p LEFT JOIN project_members m ON m.project_id = p.id GROUP BY p.id ORDER BY p.id`)).rows);
});
admin.post('/admin/projects', allow('project:manage'), async (req, res) => {
  const body = z.object({ key: z.string().trim().toUpperCase().regex(/^[A-Z]{2,6}$/, 'The short name needs 2 to 6 English letters.'), name: v.title, description: v.note }).parse(req.body);
  await inTransaction(async (db) => {
    const saved = await db.query('INSERT INTO projects (key, name, description) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING RETURNING id', [body.key, body.name, body.description]);
    if (!saved.rowCount) throw conflict('Another project already uses this short name.');
    await record(db, { projectId: saved.rows[0].id, userId: currentUser(req).id, action: 'project.added', data: { name: body.name } });
  });
  res.status(201).json({ ok: true });
});
admin.post('/admin/projects/:id/members', allow('project:manage'), async (req, res) => {
  const projectId = v.id.parse(req.params.id);
  const { userIds } = z.object({ userIds: z.array(v.id).max(500) }).parse(req.body);
  await inTransaction(async (db) => {
    const project = (await db.query('SELECT name FROM projects WHERE id = $1 FOR UPDATE', [projectId])).rows[0];
    if (!project) throw notFound('Project');
    const busy = (await db.query(`SELECT 1 FROM bugs WHERE project_id = $1 AND status <> 'done' AND assigned_to IS NOT NULL AND NOT assigned_to = ANY($2) LIMIT 1`, [projectId, userIds])).rowCount;
    if (busy) throw conflict('Someone you want to remove still has open bugs here. Give them to someone else first.');
    await db.query('DELETE FROM project_members WHERE project_id = $1 AND NOT user_id = ANY($2)', [projectId, userIds]);
    await db.query(`INSERT INTO project_members (project_id, user_id) SELECT $1, id FROM users WHERE id = ANY($2) AND role <> 'admin' ON CONFLICT DO NOTHING`, [projectId, userIds]);
    await record(db, { projectId, userId: currentUser(req).id, action: 'members.changed', data: { name: project.name, people: userIds.length } });
  });
  res.json({ ok: true });
});
/** A key for a test robot. It is shown once. Only its fingerprint is saved, so a stolen database cannot use it. */
admin.post('/admin/projects/:id/token', allow('project:manage'), async (req, res) => {
  const token = `jnk_${randomBytes(24).toString('hex')}`;
  await inTransaction(async (db) => {
    const project = (await db.query('UPDATE projects SET token_hash = $2 WHERE id = $1 RETURNING id, name', [v.id.parse(req.params.id), tokenHash(token)])).rows[0];
    if (!project) throw notFound('Project');
    await record(db, { projectId: project.id, userId: currentUser(req).id, action: 'token.made', data: { name: project.name } });
  });
  res.status(201).json({ token });
});

admin.get('/admin/history', allow('history:see'), async (req, res) => {
  const { before } = z.object({ before: v.id.optional() }).parse(req.query);
  res.json((await pool.query(
    `SELECT h.id, h.action, h.data, h.created_at, u.full_name, p.key, b.number FROM history h LEFT JOIN users u ON u.id = h.user_id LEFT JOIN projects p ON p.id = h.project_id LEFT JOIN bugs b ON b.id = h.bug_id
     WHERE ($1::int IS NULL OR h.id < $1) ORDER BY h.id DESC LIMIT 50`, [before ?? null])).rows);
});
