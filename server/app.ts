import connectPgSimple from 'connect-pg-simple';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import session from 'express-session';
import helmet from 'helmet';
import { config } from './config';
import { pool } from './db';
import { currentUser, handleErrors, loadUser, requireLogin } from './middleware';
import { admin } from './routes/admin';
import { auth } from './routes/auth';
import { bugs } from './routes/bugs';
import { projects } from './routes/projects';
import { reports } from './routes/reports';
import { robot } from './routes/robot';
import { tests } from './routes/tests';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.isProduction ? 1 : false);
  // Pictures are shown from data the page already has, so "data:" is needed for images only.
  app.use(helmet({ contentSecurityPolicy: { directives: { 'img-src': ["'self'", 'data:', 'blob:'] } } }));
  // Only pictures and result files may be large.
  const small = express.json({ limit: '60kb' }), large = express.json({ limit: '3mb' });
  app.use((req, res, next) => (/\/(pictures|results)$/.test(req.path) ? large : small)(req, res, next));
  if (!config.isTest) {
    app.use('/api', rateLimit({ windowMs: 60_000, limit: 300 }));
    app.use('/api/auth/login', rateLimit({ windowMs: 60_000, limit: 20 }));
    app.use('/api/robot', rateLimit({ windowMs: 60_000, limit: 20 }));
  }
  // A robot has a key, not a login, so it comes before the session.
  app.use('/api', robot);
  const PgStore = connectPgSimple(session);
  app.use(session({
    name: 'jonaki.sid',
    store: new PgStore({ pool, pruneSessionInterval: config.isTest ? false : 900 }),
    secret: config.sessionSecret, resave: false, saveUninitialized: false, rolling: true,
    // "strict" means another website can never use someone's login to send a request.
    cookie: { httpOnly: true, sameSite: 'strict', secure: config.isProduction, maxAge: 8 * 60 * 60_000 },
  }));
  app.use(loadUser);

  app.get('/api/health', async (_req, res) => { await pool.query('SELECT 1'); res.json({ ok: true }); });
  app.get('/api/demo-logins', async (_req, res) => {
    if (!config.demoMode) return void res.json({ logins: [] });
    res.json({ logins: (await pool.query('SELECT full_name, email, role FROM users WHERE is_demo ORDER BY id')).rows, password: process.env.DEMO_PASSWORD });
  });
  app.get('/api/notifications', requireLogin, async (req, res) => {
    res.json((await pool.query('SELECT id, kind, data, link, is_read, created_at FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 50', [currentUser(req).id])).rows);
  });
  app.post('/api/notifications/read', requireLogin, async (req, res) => {
    await pool.query('UPDATE notifications SET is_read = true WHERE user_id = $1 AND NOT is_read', [currentUser(req).id]);
    res.json({ ok: true });
  });
  app.use('/api/auth', auth);
  app.use('/api', projects);
  app.use('/api', bugs);
  app.use('/api', tests);
  app.use('/api', reports);
  app.use('/api', admin);
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'Not found.' }); });
  app.use(handleErrors);
  return app;
}
