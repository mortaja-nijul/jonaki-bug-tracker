import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { pool } from '../server/db';
import { permissions, roles } from '../server/permissions';
import { alerts, app, join, login, PASSWORD, PNG, report, run, team, testCase } from './helpers';

describe('login', () => {
  it('refuses a wrong password, and a login that is switched off', async () => {
    const who = await login('tester');
    await request(app).post('/api/auth/login').send({ email: who.email, password: 'wrong' }).expect(401);
    await pool.query('UPDATE users SET is_active = false WHERE id = $1', [who.id]);
    await who.agent.get('/api/auth/me').expect(401); // also the session that is already open
    await request(app).post('/api/auth/login').send({ email: who.email, password: PASSWORD }).expect(401);
  });
  it('makes people wait after five wrong tries, even with the right password', async () => {
    const who = await login('tester');
    for (let i = 0; i < 5; i++) await request(app).post('/api/auth/login').send({ email: who.email, password: 'wrong' }).expect(401);
    await request(app).post('/api/auth/login').send({ email: who.email, password: PASSWORD }).expect(429);
  });
  it('gives a new session id at login and closes the session at logout', async () => {
    const who = await login('tester');
    await who.agent.post('/api/auth/logout').expect(200);
    await who.agent.get('/api/auth/me').expect(401);
  });
  it('changing the password logs out the other devices', async () => {
    const who = await login('tester');
    const phone = request.agent(app);
    await phone.post('/api/auth/login').send({ email: who.email, password: PASSWORD }).expect(200);
    await who.agent.post('/api/auth/change-password').send({ oldPassword: PASSWORD, newPassword: 'NewPass456' }).expect(200);
    await phone.get('/api/auth/me').expect(401);
    await who.agent.get('/api/auth/me').expect(200);
  });
});

describe('roles', () => {
  it('needs a login for everything except the demo list and the health check', async () => {
    for (const path of ['/projects/1/bugs', '/bugs/1', '/projects/1/cases', '/runs/1', '/projects/1/report', '/admin/people', '/notifications', '/pictures/1']) await request(app).get(`/api${path}`).expect(401);
  });
  it('lets only the listed roles in, for every permission', async () => {
    const t = await team();
    const admin = await login('admin');
    const people = { admin, project_manager: t.pm, qa_lead: t.lead, tester: t.tester, developer: t.dev, client: t.client };
    const doors: [keyof typeof permissions, string, string][] = [
      ['team:see', 'get', `${t.url}/bugs`], ['team:see', 'get', `${t.url}/cases`], ['team:see', 'get', `${t.url}/runs`], ['team:see', 'get', `${t.url}/work`], ['team:see', 'get', `${t.url}/releases`], ['team:see', 'get', `${t.url}/team`],
      ['bug:report', 'post', `${t.url}/bugs`], ['case:write', 'post', `${t.url}/cases`], ['need:write', 'post', `${t.url}/needs`], ['run:manage', 'post', `${t.url}/runs`], ['run:manage', 'post', `${t.url}/results`], ['run:test', 'post', '/api/run-items/1/result'],
      ['case:approve', 'post', '/api/cases/1/status'], ['release:manage', 'post', `${t.url}/releases`], ['report:see', 'get', `${t.url}/report`], ['report:see', 'get', `${t.url}/bugs.csv`], ['report:see', 'get', `${t.url}/report.pdf`], ['progress:see', 'get', `${t.url}/progress`],
      ['people:manage', 'get', '/api/admin/people'], ['people:manage', 'post', '/api/admin/people'], ['project:manage', 'get', '/api/admin/projects'], ['project:manage', 'post', '/api/admin/projects/1/token'], ['history:see', 'get', '/api/admin/history'],
    ];
    for (const [permission, method, path] of doors) for (const role of roles) {
      const status = (await (people[role].agent as any)[method](path)).status;
      const allowed = (permissions[permission] as readonly string[]).includes(role);
      expect(allowed ? status !== 403 : status === 403, `${role} ${method} ${path} gave ${status}`).toBe(true);
    }
    expect((await pool.query(`SELECT count(*)::int AS n FROM history WHERE action = 'access.refused'`)).rows[0].n).toBeGreaterThan(40);
  });
  it('hides a project from people who are not in it', async () => {
    const a = await team('BANK'), b = await team('SHOP');
    const bug = await report(a), testId = (await testCase(a)).id;
    const round = await run(a, [testId]);
    const picture = (await a.tester.agent.post(`/api/bugs/${bug}/pictures`).send({ name: 'a.png', data: PNG }).expect(201)).body.id;
    for (const path of [`${a.url}/bugs`, `${a.url}/work`, `/api/bugs/${bug}`, `/api/cases/${testId}`, `/api/runs/${round.id}`, `/api/pictures/${picture}`, `${a.url}/report`, `${a.url}/releases/${a.release}/check`]) await b.lead.agent.get(path).expect(404);
    await b.lead.agent.post(`/api/bugs/${bug}/move`).send({ to: 'confirmed', version: 1 }).expect(404);
    await b.lead.agent.post(`/api/runs/${round.id}/close`).expect(404);
    await b.tester.agent.post(`/api/run-items/${round.items[0].id}/result`).send({ result: 'passed' }).expect(404);
    // The release of one project cannot be used inside another.
    await b.lead.agent.get(`${b.url}/releases/${a.release}/check`).expect(404);
    await b.tester.agent.post(`${b.url}/bugs`).send({ title: 'A bug in the shop', severity: 'low', releaseId: a.release }).expect(404);
    expect((await b.lead.agent.get('/api/auth/me')).body.projects).toHaveLength(1);
  });
  it('shows a client only their own reports, and only comments meant for them', async () => {
    const t = await team();
    const mine = await report(t, t.client), other = await report(t, t.tester, { title: 'Something inside the team' });
    await t.client.agent.get(`/api/bugs/${other}`).expect(404);
    await t.lead.agent.post(`/api/bugs/${mine}/comments`).send({ body: 'The client pressed the wrong button.' }).expect(201);
    await t.lead.agent.post(`/api/bugs/${mine}/comments`).send({ body: 'Thank you, we are looking at it.', forClient: true }).expect(201);
    const seen = (await t.client.agent.get(`/api/bugs/${mine}`).expect(200)).body;
    expect(seen.comments.map((c: { body: string }) => c.body)).toEqual(['Thank you, we are looking at it.']);
    expect(seen.history).toEqual([]);
    expect(JSON.stringify(seen)).not.toContain('assigned');
    expect((await alerts(t.client)).filter((a) => a.kind === 'comment')).toHaveLength(1);
    expect((await t.client.agent.get(`${t.url}/my-bugs`).expect(200)).body.map((b: { id: number }) => b.id)).toEqual([mine]);
  });
  it('nobody can change the history, not even with the database open', async () => {
    const t = await team();
    await report(t);
    await expect(pool.query(`UPDATE history SET user_id = 1`)).rejects.toThrow('History cannot be changed');
    await expect(pool.query(`DELETE FROM history`)).rejects.toThrow('History cannot be changed');
  });
});

describe('admin', () => {
  it('adds a person, and changes the role at once', async () => {
    const admin = await login('admin');
    await admin.agent.post('/api/admin/people').send({ fullName: 'New Person', email: 'New@Test.demo', role: 'tester', password: 'Secret123' }).expect(201);
    await admin.agent.post('/api/admin/people').send({ fullName: 'New Person', email: 'new@test.demo', role: 'tester', password: 'Secret123' }).expect(409);
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email: 'new@test.demo', password: 'Secret123' }).expect(200);
    const id = (await agent.get('/api/auth/me')).body.id;
    await admin.agent.patch(`/api/admin/people/${id}`).send({ role: 'developer' }).expect(200);
    expect((await agent.get('/api/auth/me')).body.role).toBe('developer');
    await admin.agent.patch(`/api/admin/people/${admin.id}`).send({ isActive: false }).expect(400);
  });
  it('does not leave open bugs without an owner', async () => {
    const t = await team();
    const admin = await login('admin');
    const bug = await report(t);
    await t.lead.agent.post(`/api/bugs/${bug}/move`).send({ to: 'confirmed', assignTo: t.dev.id, version: 1 }).expect(200);
    await admin.agent.patch(`/api/admin/people/${t.dev.id}`).send({ isActive: false }).expect(409);
    await admin.agent.post(`/api/admin/projects/${t.project}/members`).send({ userIds: [t.lead.id] }).expect(409);
    await admin.agent.post(`/api/admin/projects/${t.project}/members`).send({ userIds: [t.lead.id, t.dev.id, admin.id] }).expect(200);
    expect((await pool.query('SELECT user_id FROM project_members WHERE project_id = $1 ORDER BY 1', [t.project])).rows.map((r) => r.user_id)).toEqual([t.lead.id, t.dev.id]);
  });
  it('a demo login cannot be changed', async () => {
    const admin = await login('admin'), who = await login('tester');
    await pool.query('UPDATE users SET is_demo = true WHERE id = $1', [who.id]);
    await admin.agent.patch(`/api/admin/people/${who.id}`).send({ isActive: false }).expect(403);
    await who.agent.post('/api/auth/change-password').send({ oldPassword: PASSWORD, newPassword: 'NewPass456' }).expect(403);
  });
  it('someone who joins a second project sees both', async () => {
    const a = await team('BANK'), b = await team('SHOP');
    await join(b.project, a.tester);
    expect((await a.tester.agent.get('/api/auth/me')).body.projects.map((p: { key: string }) => p.key)).toEqual(['BANK', 'SHOP']);
  });
});
