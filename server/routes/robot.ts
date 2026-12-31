import { Router } from 'express';
import { z } from 'zod';
import { inTransaction, pool } from '../db';
import { AppError, badRequest } from '../errors';
import { importResults } from '../services/tests';
import * as v from '../validation';
import { tokenHash } from './admin';

export const robot = Router();

/** For automated tests: send a JUnit file with the project's key. The release is chosen by its name. */
robot.post('/robot/results', async (req, res) => {
  const token = /^Bearer (jnk_[a-f0-9]{48})$/.exec(req.get('Authorization') ?? '')?.[1];
  const project = token && (await pool.query('SELECT id, key FROM projects WHERE token_hash = $1', [tokenHash(token)])).rows[0];
  if (!project) throw new AppError(401, 'The project key is not correct.');
  const body = z.object({ xml: z.string().min(1), name: z.string().trim().min(3).max(100), environment: v.shortText, release: z.string().max(40) }).parse(req.body);
  const release = (await pool.query('SELECT id FROM releases WHERE project_id = $1 AND name = $2', [project.id, body.release])).rows[0];
  if (!release) throw badRequest('There is no release with this name.');
  res.status(201).json(await inTransaction((db) => importResults(db, null, project, { ...body, releaseId: release.id })));
});
