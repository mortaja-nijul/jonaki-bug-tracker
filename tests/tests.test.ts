import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { pool } from '../server/db';
import { readResults } from '../server/services/result-file';
import { alerts, app, bugRow, join, login, move, report, run, team, testCase, type Team } from './helpers';

const need = async (t: Team, title = 'Money moves only once'): Promise<number> => {
  await t.lead.agent.post(`${t.url}/needs`).send({ title }).expect(201);
  return (await t.lead.agent.get(`${t.url}/needs`)).body.at(-1).id;
};
const check = async (t: Team) => (await t.pm.agent.get(`${t.url}/releases/${t.release}/check`).expect(200)).body;
const rule = (c: { checks: { rule: string }[] }, name: string) => c.checks.find((x) => x.rule === name) as any;
const xml = (...cases: string[]) => `<?xml version="1.0"?><testsuites><testsuite name="s">${cases.join('')}</testsuite></testsuites>`;

describe('test cases', () => {
  it('a tester writes, a lead approves, and only ready cases can be run', async () => {
    const t = await team();
    const draft = await testCase(t, {}, 'draft');
    expect((await alerts(t.lead))[0].kind).toBe('case_to_approve');
    await t.tester.agent.post(`/api/cases/${draft.id}/status`).send({ status: 'ready' }).expect(403);
    await t.lead.agent.post(`${t.url}/runs`).send({ name: 'Round', releaseId: t.release, caseIds: [draft.id], testerIds: [t.tester.id] }).expect(400);
    await t.lead.agent.post(`/api/cases/${draft.id}/status`).send({ status: 'ready' }).expect(200);
    await run(t, [draft.id]);
  });
  it('a tester who changes a ready case sends it back for a new look', async () => {
    const t = await team();
    const { id } = await testCase(t);
    const old = (await t.tester.agent.get(`/api/cases/${id}`)).body;
    const body = { title: 'Send money to two friends', area: old.area, priority: 'high', steps: old.steps, version: old.version };
    await t.tester.agent.patch(`/api/cases/${id}`).send(body).expect(200);
    expect((await t.tester.agent.get(`/api/cases/${id}`)).body.status).toBe('draft');
    await t.tester.agent.patch(`/api/cases/${id}`).send(body).expect(409); // an old version
  });
  it('an old result keeps the steps it was made with', async () => {
    const t = await team();
    const { id } = await testCase(t);
    const round = await run(t, [id]);
    const old = (await t.lead.agent.get(`/api/cases/${id}`)).body;
    await t.lead.agent.patch(`/api/cases/${id}`).send({ title: 'A new title for it', area: 'Money', priority: 'low', steps: [{ action: 'Do something else' }], version: old.version }).expect(200);
    const item = (await t.tester.agent.get(`/api/runs/${round.id}`)).body.items[0];
    expect(item.title).toBe('Send money to a friend');
    expect(item.steps).toHaveLength(2);
  });
  it('a requirement of another project cannot be linked', async () => {
    const a = await team('BANK'), b = await team('SHOP');
    const other = await need(b);
    await a.tester.agent.post(`${a.url}/cases`).send({ title: 'A normal test', area: 'Money', priority: 'low', steps: [{ action: 'Press' }], needIds: [other] }).expect(404);
  });
});

describe('test runs', () => {
  it('shares the tests between the testers', async () => {
    const t = await team();
    const second = await login('tester');
    await join(t.project, second);
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push((await testCase(t)).id);
    const { id, items } = await run(t, ids, [t.tester, second]);
    expect(items.map((i) => i.assigned_to)).toEqual([t.tester.id, second.id, t.tester.id, second.id]);
    expect((await alerts(second))[0]).toMatchObject({ kind: 'tests_for_you', link: `/runs/${id}` });
    await second.agent.post(`/api/run-items/${items[0].id}/result`).send({ result: 'passed' }).expect(403); // not their test
  });
  it('a failed test becomes a bug in one step, with everything copied', async () => {
    const t = await team();
    const { items } = await run(t, [(await testCase(t)).id]);
    const url = `/api/run-items/${items[0].id}/result`;
    await t.tester.agent.post(url).send({ result: 'failed' }).expect(400); // say what happened
    const made = (await t.tester.agent.post(url).send({ result: 'failed', note: 'Two receipts are shown', bug: { title: 'Two receipts for one transfer', severity: 'high' } }).expect(200)).body.bug;
    expect(made.code).toBe('BANK-1');
    expect(await bugRow(made.id)).toMatchObject({
      steps: 'The account has money.\n1. Press Send\n2. Open the account', expected: 'A receipt is shown\nThe balance is lower', actual: 'Two receipts are shown', environment: 'Chrome', area: 'Transfers', release_id: t.release, priority: 'high', reported_by: t.tester.id,
    });
    expect((await t.dev.agent.get(`/api/bugs/${made.id}`)).body.tests[0]).toMatchObject({ title: 'Send money to a friend', result: 'failed' });
  });
  it('a failed test can point to a bug that is already there', async () => {
    const t = await team();
    const bug = await report(t);
    const { items } = await run(t, [(await testCase(t)).id]);
    await t.tester.agent.post(`/api/run-items/${items[0].id}/result`).send({ result: 'failed', note: 'Same as before', sameAs: bug }).expect(200);
    expect((await pool.query('SELECT count(*)::int AS n FROM bugs')).rows[0].n).toBe(1);
    expect((await t.dev.agent.get(`/api/bugs/${bug}`)).body.tests).toHaveLength(1);
  });
  it('if the bug cannot be saved, the result is not saved either', async () => {
    const t = await team();
    const { items } = await run(t, [(await testCase(t)).id]);
    await t.tester.agent.post(`/api/run-items/${items[0].id}/result`).send({ result: 'failed', note: 'Something bad', sameAs: 999 }).expect(404);
    expect((await pool.query('SELECT result FROM run_items')).rows[0].result).toBe('untested');
  });
  it('a closed run cannot be changed', async () => {
    const t = await team();
    const round = await run(t, [(await testCase(t)).id]);
    await t.lead.agent.post(`/api/runs/${round.id}/close`).expect(200);
    await t.lead.agent.post(`/api/runs/${round.id}/close`).expect(404);
    await t.tester.agent.post(`/api/run-items/${round.items[0].id}/result`).send({ result: 'passed' }).expect(409);
  });
});

describe('automated results', () => {
  it('reads passed, failed, crashed and skipped tests', () => {
    const list = readResults(xml(
      '<testcase classname="login.spec" name="opens &amp; closes"/>',
      '<testcase name="b"><failure message="Expected 1 &lt; 2">at line 5</failure></testcase>',
      '<testcase name="c"><error><![CDATA[Crash <here>]]></error></testcase>', "<testcase name='d'><skipped/></testcase>",
      '<testcase name="e"><system-out>Some text with failure in it</system-out></testcase>', '<testcase name="f > g"/>'));
    expect(list.map((r) => [r.name, r.result])).toEqual([['login.spec › opens & closes', 'passed'], ['b', 'failed'], ['c', 'failed'], ['d', 'skipped'], ['e', 'passed'], ['f > g', 'passed']]);
    expect(list[1].note).toBe('Expected 1 < 2\nat line 5');
    expect(list[2].note).toBe('Crash <here>');
  });
  it('refuses files that are not safe or have no results', () => {
    expect(() => readResults('<!DOCTYPE x [<!ENTITY a SYSTEM "file:///etc/passwd">]><testsuite/>')).toThrow('not safe');
    expect(() => readResults('<html></html>')).toThrow('No test results');
    expect(() => readResults('')).toThrow('No test results');
  });
  it('reads a large broken file quickly', () => {
    const start = Date.now();
    expect(() => readResults('<a '.repeat(200_000))).toThrow();
    expect(() => readResults(`<testcase ${'a="'.repeat(100_000)}`)).toThrow();
    expect(Date.now() - start).toBeLessThan(3000);
  });
  it('finds the test case by its number or its saved name', async () => {
    const t = await team();
    const one = await testCase(t), two = await testCase(t, { automationKey: 'pay.spec › pays a bill' });
    const answer = (await t.lead.agent.post(`${t.url}/results`).send({
      name: 'Night build', releaseId: t.release, xml: xml(`<testcase name="BANK-T${one.number} works"/>`, `<testcase name="BANK-T${one.number} again"><failure message="No"/></testcase>`, '<testcase classname="pay.spec" name="pays a bill"/>', '<testcase name="BANK-T99 unknown"/>'),
    }).expect(201)).body;
    expect(answer).toMatchObject({ matched: 2, failed: 1, unknown: ['BANK-T99 unknown'], unknownCount: 1 });
    const items = (await t.lead.agent.get(`/api/runs/${answer.id}`)).body.items;
    // Two results for one case: the failure counts.
    expect(items.map((i: { case_id: number; result: string }) => [i.case_id, i.result])).toEqual([[one.id, 'failed'], [two.id, 'passed']]);
  });
  it('a robot can send results with the project key, and only with it', async () => {
    const t = await team();
    const admin = await login('admin');
    const { number } = await testCase(t);
    const body = { name: 'From GitHub', release: '1.0', xml: xml(`<testcase name="BANK-T${number}"/>`) };
    const token = (await admin.agent.post(`/api/admin/projects/${t.project}/token`).expect(201)).body.token;
    await request(app).post('/api/robot/results').send(body).expect(401);
    await request(app).post('/api/robot/results').set('Authorization', `Bearer jnk_${'0'.repeat(48)}`).send(body).expect(401);
    await request(app).post('/api/robot/results').set('Authorization', `Bearer ${token}`).send(body).expect(201);
    expect((await pool.query('SELECT token_hash FROM projects')).rows[0].token_hash).not.toContain(token);
    // A new key switches the old one off.
    await admin.agent.post(`/api/admin/projects/${t.project}/token`).expect(201);
    await request(app).post('/api/robot/results').set('Authorization', `Bearer ${token}`).send(body).expect(401);
  });
});

describe('coverage and release check', () => {
  it('shows which requirement has no test, fails or passes', async () => {
    const t = await team();
    const [a, b, c] = [await need(t, 'First requirement'), await need(t, 'Second requirement'), await need(t, 'Third requirement')];
    const [good, bad] = [await testCase(t, { needIds: [a] }), await testCase(t, { needIds: [a, b] })];
    const states = async () => (await t.dev.agent.get(`${t.url}/releases/${t.release}/coverage`).expect(200)).body.map((n: { id: number; state: string }) => [n.id, n.state]);
    expect(await states()).toEqual([[a, 'not_run'], [b, 'not_run'], [c, 'no_test']]);
    const { items } = await run(t, [good.id, bad.id]);
    await t.tester.agent.post(`/api/run-items/${items[0].id}/result`).send({ result: 'passed' }).expect(200);
    await t.tester.agent.post(`/api/run-items/${items[1].id}/result`).send({ result: 'failed', note: 'It broke', bug: { title: 'Something is broken', severity: 'low' } }).expect(200);
    expect(await states()).toEqual([[a, 'failing'], [b, 'failing'], [c, 'no_test']]);
    // Testing again: the newest result counts.
    const again = await run(t, [bad.id]);
    await t.tester.agent.post(`/api/run-items/${again.items[0].id}/result`).send({ result: 'passed' }).expect(200);
    expect(await states()).toEqual([[a, 'passing'], [b, 'passing'], [c, 'no_test']]);
  });
  it('is green only when all five checks are green', async () => {
    const t = await team();
    expect((await check(t)).ready).toBe(false); // an empty project is not ready
    const { id } = await testCase(t, { needIds: [await need(t)] });
    const { items } = await run(t, [id]);
    expect(rule(await check(t), 'all_run')).toMatchObject({ ok: false, value: 1 });
    await t.tester.agent.post(`/api/run-items/${items[0].id}/result`).send({ result: 'passed' }).expect(200);
    expect((await check(t)).ready).toBe(true);
    const bug = await report(t, t.tester, { severity: 'critical' }); // no release chosen, so it could be in this one
    expect(rule(await check(t), 'no_serious')).toMatchObject({ ok: false, value: 1 });
    await move(t.lead, bug, 'confirmed', { assignTo: t.dev.id });
    await move(t.dev, bug, 'fixing');
    await move(t.dev, bug, 'to_check', { note: 'Fixed now.' });
    expect(rule(await check(t), 'fixes_checked').ok).toBe(false);
    await move(t.tester, bug, 'done', { resolution: 'fixed' });
    expect((await check(t)).ready).toBe(true);
  });
  it('never rounds a pass rate up', async () => {
    const t = await team();
    await pool.query('UPDATE releases SET min_pass = 67');
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push((await testCase(t)).id);
    const { items } = await run(t, ids);
    for (const [i, item] of items.entries()) await t.tester.agent.post(`/api/run-items/${item.id}/result`).send(i ? { result: 'passed' } : { result: 'failed', note: 'It broke' }).expect(200);
    expect(rule(await check(t), 'pass_rate')).toMatchObject({ value: 66, ok: false }); // 66.67%
  });
  it('a release with red checks needs a written reason that stays', async () => {
    const t = await team();
    const url = `${t.url}/releases/${t.release}/decide`;
    await t.lead.agent.post(url).send({ note: 'I want to' }).expect(403);
    await t.pm.agent.post(url).send({ note: '' }).expect(400);
    await t.pm.agent.post(url).send({ note: 'The client needs the fix for Eid today.' }).expect(200);
    await t.pm.agent.post(url).send({ note: 'The client needs the fix for Eid today.' }).expect(400);
    expect((await pool.query(`SELECT data FROM history WHERE action = 'release.out'`)).rows[0].data).toMatchObject({ ready: false, note: 'The client needs the fix for Eid today.' });
    expect((await alerts(t.client))[0].kind).toBe('release_out');
    const { id } = await testCase(t);
    await t.lead.agent.post(`${t.url}/runs`).send({ name: 'Too late', releaseId: t.release, caseIds: [id], testerIds: [t.tester.id] }).expect(400);
  });
});
