import bcrypt from 'bcryptjs';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { config, rules } from '../config';
import { pool } from '../db';
import { AppError, forbidden } from '../errors';
import { currentUser, requireLogin } from '../middleware';
import { permissionsOf } from '../permissions';
import { record } from '../services/records';
import * as v from '../validation';

export const auth = Router();
export const hash = (secret: string) => bcrypt.hash(secret, config.hashRounds);
// Compared when the email does not exist, so both cases take the same time.
const nobody = bcrypt.hashSync('nobody', config.hashRounds);

// A new session id after login stops session fixation attacks.
const freshSession = (req: Request) => new Promise<void>((done, fail) => req.session.regenerate((e) => (e ? fail(e) : done())));

auth.post('/login', async (req, res) => {
  const body = z.object({ email: v.email, password: z.string().max(200) }).parse(req.body);
  const wrong = (await pool.query(
    `SELECT count(*)::int AS n FROM login_events WHERE email = $1 AND NOT success AND created_at > now() - make_interval(mins => $2)
     AND created_at > coalesce((SELECT max(created_at) FROM login_events WHERE email = $1 AND success), '-infinity')`, [body.email, rules.lockMinutes])).rows[0].n;
  if (wrong >= rules.loginTries) throw new AppError(429, 'Too many wrong tries. Wait 15 minutes.');
  const user = (await pool.query('SELECT id, password_hash, is_active FROM users WHERE email = $1', [body.email])).rows[0];
  const ok = (await bcrypt.compare(body.password, user?.password_hash ?? nobody)) && user?.is_active === true;
  await pool.query('INSERT INTO login_events (email, success) VALUES ($1, $2)', [body.email, ok]);
  if (!ok) throw new AppError(401, 'The email or password is not correct.');
  await freshSession(req);
  req.session.userId = user.id;
  await record(pool, { userId: user.id, action: 'login' });
  res.json({ ok: true });
});

auth.post('/logout', requireLogin, async (req, res) => {
  await new Promise<void>((done, fail) => req.session.destroy((e) => (e ? fail(e) : done())));
  res.clearCookie('jonaki.sid').json({ ok: true });
});

auth.get('/me', requireLogin, async (req, res) => {
  const user = currentUser(req);
  const projects = (await pool.query('SELECT p.id, p.key, p.name FROM projects p JOIN project_members m ON m.project_id = p.id WHERE m.user_id = $1 ORDER BY p.id', [user.id])).rows;
  res.json({ ...user, permissions: permissionsOf(user.role), projects });
});

auth.post('/change-password', requireLogin, async (req, res) => {
  const user = currentUser(req);
  if (user.is_demo) throw forbidden('Demo logins cannot be changed.');
  const body = z.object({ oldPassword: z.string().max(200), newPassword: v.newPassword }).parse(req.body);
  const saved = (await pool.query('SELECT password_hash FROM users WHERE id = $1', [user.id])).rows[0];
  if (!(await bcrypt.compare(body.oldPassword, saved.password_hash))) throw forbidden('The old password is not correct.');
  await pool.query('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, await hash(body.newPassword)]);
  // Log out every other device.
  await pool.query(`DELETE FROM session WHERE (sess->>'userId')::int = $1 AND sid <> $2`, [user.id, req.sessionID]);
  await record(pool, { userId: user.id, action: 'password.changed' });
  res.json({ ok: true });
});
