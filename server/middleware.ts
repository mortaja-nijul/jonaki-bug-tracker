import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from './db';
import { AppError, forbidden, notFound } from './errors';
import { can, type Permission, type Role } from './permissions';
import { record } from './services/records';
import * as v from './validation';

export type User = { id: number; full_name: string; email: string; role: Role; is_demo: boolean };
export type Project = { id: number; key: string; name: string; description: string };

declare module 'express-session' { interface SessionData { userId: number } }
declare global { namespace Express { interface Request { user?: User } } }

/** Reads the user on every request, so a switched-off login or a changed role counts at once. */
export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  if (req.session.userId) {
    req.user = (await pool.query<User>('SELECT id, full_name, email, role, is_demo FROM users WHERE id = $1 AND is_active', [req.session.userId])).rows[0];
  }
  next();
}

export function currentUser(req: Request): User {
  if (!req.user) throw new AppError(401, 'Please log in first.');
  return req.user;
}
export const requireLogin = (req: Request, _res: Response, next: NextFunction) => { currentUser(req); next(); };

/** Stops anyone without the permission, and writes the attempt down. */
export const allow = (permission: Permission) => async (req: Request, _res: Response, next: NextFunction) => {
  const user = currentUser(req);
  if (!can(user.role, permission)) {
    await record(pool, { userId: user.id, action: 'access.refused', data: { page: `${req.method} ${req.baseUrl}${req.path}`.slice(0, 200) } });
    throw forbidden();
  }
  next();
};

/** The project in the address. People outside the project get "not found", so they cannot even learn that it exists. */
export async function projectOf(req: Request): Promise<Project> {
  const project = (await pool.query<Project>(
    `SELECT p.id, p.key, p.name, p.description FROM projects p JOIN project_members m ON m.project_id = p.id AND m.user_id = $2 WHERE p.id = $1`,
    [v.id.parse(req.params.projectId), currentUser(req).id])).rows[0];
  if (!project) throw notFound('Project');
  return project;
}

export function handleErrors(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (error instanceof AppError) return void res.status(error.status).json({ error: error.message });
  if (error instanceof z.ZodError) return void res.status(400).json({ error: error.issues[0].message });
  if ((error as { code?: string }).code === '23505') return void res.status(409).json({ error: 'This already exists.' });
  const status = (error as { status?: number }).status;
  if (status === 413) return void res.status(413).json({ error: 'The file is too large.' });
  if (status && status >= 400 && status < 500) return void res.status(status).json({ error: 'The request could not be read.' });
  console.error(error);
  res.status(500).json({ error: 'Something went wrong. Try again.' });
}
