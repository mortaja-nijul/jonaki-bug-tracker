import request from 'supertest';
import { createApp } from '../server/app';
import { pool } from '../server/db';
import type { Role } from '../server/permissions';
import { hash } from '../server/routes/auth';

export const app = createApp();
export const PASSWORD = 'Testing123';
let next = 0;

/** Creates a login with this role and logs in through the real API. */
export async function login(role: Role) {
  const email = `${role}${next++}@test.demo`;
  const id: number = (await pool.query('INSERT INTO users (full_name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id', [`Test ${role}`, email, await hash(PASSWORD), role])).rows[0].id;
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
  return { id, email, role, agent };
}
export type Login = Awaited<ReturnType<typeof login>>;

/** A project with one open release, and one person of each role inside. */
export async function team(key = 'BANK') {
  const project: number = (await pool.query('INSERT INTO projects (key, name) VALUES ($1, $2) RETURNING id', [key, `Project ${key}`])).rows[0].id;
  const release: number = (await pool.query(`INSERT INTO releases (project_id, name, due_on) VALUES ($1, '1.0', '2027-02-01') RETURNING id`, [project])).rows[0].id;
  const [pm, lead, tester, dev, client] = [await login('project_manager'), await login('qa_lead'), await login('tester'), await login('developer'), await login('client')];
  for (const p of [pm, lead, tester, dev, client]) await join(project, p);
  return { project, release, pm, lead, tester, dev, client, url: `/api/projects/${project}` };
}
export type Team = Awaited<ReturnType<typeof team>>;
export const join = (project: number, who: Login) => pool.query('INSERT INTO project_members VALUES ($1, $2)', [project, who.id]);

export async function report(t: Team, who: Login = t.tester, more: object = {}): Promise<number> {
  return (await who.agent.post(`${t.url}/bugs`).send({ title: 'Balance is wrong after a transfer', severity: 'medium', ...more }).expect(201)).body.id;
}
export const bugRow = async (id: number) => (await pool.query('SELECT * FROM bugs WHERE id = $1', [id])).rows[0];
/** Takes one step, always with the newest version of the bug. */
export const move = async (who: Login, id: number, to: string, more: object = {}) =>
  who.agent.post(`/api/bugs/${id}/move`).send({ to, version: (await bugRow(id)).version, ...more });

export async function testCase(t: Team, more: object = {}, status = 'ready'): Promise<{ id: number; number: number }> {
  const made = (await t.tester.agent.post(`${t.url}/cases`).send({
    title: 'Send money to a friend', area: 'Transfers', priority: 'high', beforeStart: 'The account has money.', steps: [{ action: 'Press Send', expected: 'A receipt is shown' }, { action: 'Open the account', expected: 'The balance is lower' }], ...more,
  }).expect(201)).body;
  if (status !== 'draft') await t.lead.agent.post(`/api/cases/${made.id}/status`).send({ status }).expect(200);
  return made;
}
export async function run(t: Team, caseIds: number[], testers: Login[] = [t.tester]) {
  const id = (await t.lead.agent.post(`${t.url}/runs`).send({ name: 'First round', environment: 'Chrome', releaseId: t.release, caseIds, testerIds: testers.map((x) => x.id) }).expect(201)).body.id as number;
  const items = (await t.lead.agent.get(`/api/runs/${id}`).expect(200)).body.items as { id: number; case_id: number; assigned_to: number }[];
  return { id, items };
}
export const alerts = async (who: Login) => (await who.agent.get('/api/notifications').expect(200)).body as { kind: string; link: string; data: Record<string, string> }[];
export const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
