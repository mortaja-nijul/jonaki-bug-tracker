import { describe, expect, it } from 'vitest';
import { pool } from '../server/db';
import { steps } from '../server/services/bugs';
import { likeness } from '../server/services/similar';
import { alerts, bugRow, join, login, move, PNG, report, team } from './helpers';

describe('the life of a bug', () => {
  it('goes from new to fixed, and tells the right person at each step', async () => {
    const t = await team();
    const id = await report(t);
    expect((await alerts(t.lead))[0].kind).toBe('new_bug');
    expect((await move(t.lead, id, 'confirmed', { assignTo: t.dev.id })).status).toBe(200);
    expect((await alerts(t.dev))[0]).toMatchObject({ kind: 'given_to_you', link: `/bugs/${id}`, data: { bug: 'BANK-1' } });
    expect((await move(t.dev, id, 'fixing')).status).toBe(200);
    expect((await move(t.dev, id, 'to_check', { note: 'The sum was made before the fee.' })).status).toBe(200);
    expect((await alerts(t.tester))[0].kind).toBe('ready_to_check');
    expect((await move(t.tester, id, 'done', { resolution: 'fixed' })).status).toBe(200);
    expect(await bugRow(id)).toMatchObject({ status: 'done', resolution: 'fixed', fixed_by: t.dev.id, reopened: 0 });
    expect((await alerts(t.dev))[0].kind).toBe('fixed');
    const page = (await t.pm.agent.get(`/api/bugs/${id}`).expect(200)).body;
    expect(page.history.map((h: { action: string }) => h.action)).toEqual(['bug.moved', 'bug.moved', 'bug.moved', 'bug.moved', 'bug.reported']);
  });
  it('refuses every step that is not on the list, for every role', async () => {
    const t = await team();
    const id = await report(t);
    const all = ['new', 'confirmed', 'fixing', 'to_check', 'done'];
    const fields: Record<string, string> = { done: `status = 'done', resolution = 'fixed', done_at = now()` };
    for (const from of all) for (const to of all) for (const who of [t.pm, t.lead, t.tester, t.dev]) {
      await pool.query(`UPDATE bugs SET ${fields[from] ?? `status = '${from}', resolution = NULL, done_at = NULL`}, assigned_to = $2, fixed_by = NULL WHERE id = $1`, [id, t.dev.id]);
      const ok = steps.some((s) => s.from === from && s.to === to && (s.resolution ?? null) === (to === 'done' ? 'fixed' : null)
        && ({ 'bug:sort': [t.pm, t.lead], 'bug:drop': [t.pm], 'bug:fix': [t.dev], 'bug:check': [t.tester, t.lead] } as Record<string, unknown[]>)[s.need].includes(who));
      const status = (await move(who, id, to, { note: 'A good reason', ...(to === 'done' ? { resolution: 'fixed' } : {}) })).status;
      expect(status === 200, `${who.role}: ${from} to ${to} gave ${status}`).toBe(ok);
    }
  });
  it('counts how often a bug came back', async () => {
    const t = await team();
    const id = await report(t);
    await move(t.lead, id, 'confirmed', { assignTo: t.dev.id });
    await move(t.dev, id, 'fixing');
    await move(t.dev, id, 'to_check', { note: 'Fixed now.' });
    expect((await move(t.tester, id, 'fixing')).status).toBe(400); // a note is needed
    expect((await move(t.tester, id, 'fixing', { note: 'It still happens in Firefox.' })).status).toBe(200);
    expect((await alerts(t.dev))[0].kind).toBe('still_broken');
    await move(t.dev, id, 'to_check', { note: 'Fixed for Firefox.' });
    await move(t.tester, id, 'done', { resolution: 'fixed' });
    await move(t.tester, id, 'confirmed', { note: 'It is back since today.' });
    expect(await bugRow(id)).toMatchObject({ status: 'confirmed', reopened: 2, done_at: null, resolution: null, assigned_to: t.dev.id });
  });
  it('a developer cannot take the bug of another developer', async () => {
    const t = await team();
    const other = await login('developer');
    await join(t.project, other);
    const id = await report(t);
    await move(t.lead, id, 'confirmed', { assignTo: t.dev.id });
    expect((await move(other, id, 'fixing')).status).toBe(403);
    await move(t.dev, id, 'fixing');
    expect((await move(t.dev, id, 'confirmed', { note: 'This is in the payment part, not mine.' })).status).toBe(200);
    expect((await bugRow(id)).assigned_to).toBeNull();
    expect((await move(other, id, 'fixing')).status).toBe(200); // it is free now
    expect((await bugRow(id)).assigned_to).toBe(other.id);
  });
  it('nobody checks their own fix, even after changing role', async () => {
    const t = await team();
    const id = await report(t);
    await move(t.lead, id, 'confirmed', { assignTo: t.dev.id });
    await move(t.dev, id, 'fixing');
    await move(t.dev, id, 'to_check', { note: 'Fixed now.' });
    await pool.query(`UPDATE users SET role = 'tester' WHERE id = $1`, [t.dev.id]);
    expect((await move(t.dev, id, 'done', { resolution: 'fixed' })).status).toBe(403);
    expect((await t.dev.agent.get(`/api/bugs/${id}`)).body.steps_open).toEqual([]);
  });
  it('shows each person only the steps they can take', async () => {
    const t = await team();
    const id = await report(t);
    const open = async (who: typeof t.pm) => (await who.agent.get(`/api/bugs/${id}`)).body.steps_open.map((s: { to: string; resolution?: string }) => s.resolution ?? s.to);
    expect(await open(t.lead)).toEqual(['confirmed', 'duplicate', 'not_a_bug']);
    expect(await open(t.pm)).toEqual(['confirmed', 'duplicate', 'not_a_bug', 'wont_fix']);
    expect(await open(t.dev)).toEqual([]);
  });
  it('closes a duplicate and points to the first bug', async () => {
    const t = await team();
    const first = await report(t), second = await report(t), third = await report(t);
    expect((await move(t.lead, second, 'done', { resolution: 'duplicate' })).status).toBe(400);
    expect((await move(t.lead, second, 'done', { resolution: 'duplicate', duplicateOf: second })).status).toBe(400);
    expect((await move(t.lead, second, 'done', { resolution: 'duplicate', duplicateOf: first })).status).toBe(200);
    expect((await move(t.lead, third, 'done', { resolution: 'duplicate', duplicateOf: second })).status).toBe(400); // no chains
    expect((await t.pm.agent.get(`/api/bugs/${second}`)).body.duplicate_title).toBe('BANK-1 Balance is wrong after a transfer');
    // A duplicate that is opened again is no longer a duplicate.
    await move(t.tester, second, 'confirmed', { note: 'This one is different.' });
    expect((await bugRow(second)).duplicate_of).toBeNull();
  });
});

describe('many people at the same time', () => {
  it('gives every bug its own number', async () => {
    const t = await team();
    await Promise.all(Array.from({ length: 12 }, () => report(t)));
    const numbers = (await pool.query('SELECT number FROM bugs ORDER BY number')).rows.map((r) => r.number);
    expect(numbers).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });
  it('two people move the same bug: one wins, the other is told', async () => {
    const t = await team();
    const id = await report(t);
    const answers = await Promise.all([t.lead, t.pm].map((who) => who.agent.post(`/api/bugs/${id}/move`).send({ to: 'confirmed', version: 1 })));
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
  });
  it('an old page cannot overwrite a newer change', async () => {
    const t = await team();
    const id = await report(t);
    await t.lead.agent.patch(`/api/bugs/${id}`).send({ severity: 'high', version: 1 }).expect(200);
    await t.tester.agent.patch(`/api/bugs/${id}`).send({ title: 'An older idea of the title', version: 1 }).expect(409);
    expect(await bugRow(id)).toMatchObject({ severity: 'high', title: 'Balance is wrong after a transfer' });
  });
});

describe('changing a bug', () => {
  it('writes down what changed, with names and not numbers', async () => {
    const t = await team();
    const id = await report(t);
    await t.lead.agent.patch(`/api/bugs/${id}`).send({ priority: 'high', assignedTo: t.dev.id, releaseId: t.release, version: 1 }).expect(200);
    const lines = (await t.pm.agent.get(`/api/bugs/${id}`)).body.history.filter((h: { action: string }) => h.action === 'bug.changed').map((h: { data: object }) => h.data);
    expect(lines).toEqual(expect.arrayContaining([{ field: 'priority', from: 'medium', to: 'high' }, { field: 'assigned_to', from: '', to: 'Test developer' }, { field: 'release_id', from: '', to: '1.0' }]));
  });
  it('lets a tester correct their own words, but not the priority', async () => {
    const t = await team();
    const mine = await report(t), other = await report(t, t.pm);
    await t.tester.agent.patch(`/api/bugs/${mine}`).send({ steps: '1. Send money', version: 1 }).expect(200);
    await t.tester.agent.patch(`/api/bugs/${mine}`).send({ priority: 'high', version: 2 }).expect(403);
    await t.tester.agent.patch(`/api/bugs/${other}`).send({ steps: '1. Send money', version: 1 }).expect(403);
    await t.lead.agent.patch(`/api/bugs/${mine}`).send({ assignedTo: t.tester.id, version: 2 }).expect(400); // not a developer
  });
  it('checks what people send', async () => {
    const t = await team();
    for (const bad of [{ title: 'Bug' }, { severity: 'terrible' }, { title: 'x'.repeat(200) }, { steps: 'x'.repeat(5000) }]) {
      await t.tester.agent.post(`${t.url}/bugs`).send({ title: 'A normal title', severity: 'low', ...bad }).expect(400);
    }
    await t.tester.agent.get('/api/bugs/abc').expect(400);
    await t.tester.agent.get('/api/bugs/999').expect(404);
  });
});

describe('pictures', () => {
  it('saves a picture with its marks and gives back the same bytes', async () => {
    const t = await team();
    const id = await report(t);
    const marks = [{ x: 10, y: 20, w: 30, h: 15 }];
    const picture = (await t.tester.agent.post(`/api/bugs/${id}/pictures`).send({ name: 'screen.png', data: PNG, marks }).expect(201)).body.id;
    expect((await t.dev.agent.get(`/api/bugs/${id}`)).body.pictures[0]).toMatchObject({ id: picture, name: 'screen.png', marks });
    expect((await t.dev.agent.get(`/api/pictures/${picture}`).expect(200)).body).toEqual({ type: 'image/png', data: PNG });
    await t.dev.agent.delete(`/api/pictures/${picture}`).expect(403);
    await t.tester.agent.delete(`/api/pictures/${picture}`).expect(200);
  });
  it('refuses a file that only says it is a picture, and more than six pictures', async () => {
    const t = await team();
    const id = await report(t);
    await t.tester.agent.post(`/api/bugs/${id}/pictures`).send({ name: 'page.png', data: Buffer.from('<script>alert(1)</script>').toString('base64') }).expect(400);
    await t.tester.agent.post(`/api/bugs/${id}/pictures`).send({ name: 'x.png', data: 'not base64!' }).expect(400);
    for (let i = 0; i < 6; i++) await t.tester.agent.post(`/api/bugs/${id}/pictures`).send({ name: 'a.png', data: PNG }).expect(201);
    await t.tester.agent.post(`/api/bugs/${id}/pictures`).send({ name: 'a.png', data: PNG }).expect(400);
  });
});

describe('is it already reported?', () => {
  it('finds the same bug in other words, in English and in Bangla', () => {
    expect(likeness('Transfer is sent twice on a slow connection', 'Slow connection: transfers sent twice')).toBeGreaterThan(0.8);
    expect(likeness('টাকা দুইবার পাঠানো হয়', 'দুইবার টাকা পাঠানো হয় ধীর নেটে')).toBeGreaterThan(0.4);
    expect(likeness('Transfer is sent twice', 'Login page is empty')).toBe(0);
    expect(likeness('Card is blocked', 'Card number looks strange in the list')).toBe(0); // one shared word is not enough
    expect(likeness('', 'Anything')).toBe(0);
  });
  it('shows the best match first, and leaves out known duplicates', async () => {
    const t = await team();
    const first = await report(t, t.tester, { title: 'Transfer is sent twice on a slow connection' });
    const copy = await report(t, t.tester, { title: 'Transfer sent twice on slow connection' });
    await report(t, t.tester, { title: 'Logout button is hidden' });
    await move(t.lead, copy, 'done', { resolution: 'duplicate', duplicateOf: first });
    const found = (await t.tester.agent.post(`${t.url}/similar`).send({ title: 'transfer sent twice, slow phone' }).expect(200)).body;
    expect(found.map((b: { id: number }) => b.id)).toEqual([first]);
  });
});
