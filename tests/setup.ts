import { afterAll, beforeAll, beforeEach } from 'vitest';
import { pool } from '../server/db';
import { migrate } from '../server/migrate';

beforeAll(migrate);
beforeEach(() => pool.query('TRUNCATE users, projects, history, login_events, session RESTART IDENTITY CASCADE'));
afterAll(() => pool.end());
