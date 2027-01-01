import { describe, expect, it } from 'vitest';
import { pool } from '../server/db';
import { fillDemoData } from '../server/demo-data';
import { csvCell } from '../server/services/report';
import { login, move, report, team } from './helpers';

describe('reports', () => {
  it('counts what was found, closed and still open', async () => {
    const t = await team();
    const [a, b] = [await report(t, t.tester, { severity: 'high', area: 'Cards' }), await report(t)];
    await move(t.lead, b, 'done', { resolution: 'not_a_bug', note: 'It works like this.' });
    await pool.query(`UPDATE bugs SET created_at = now() - interval '3 days' WHERE id = $1`, [a]);
    const r = (await t.pm.agent.get(`${t.url}/report?days=7`).expect(200)).body;
    expect(r.totals).toMatchObject({ open: 1, found: 2, closed: 1, fixed: 0, fix_days: null });
    expect(r.perDay).toHaveLength(7);
    expect(r.perDay.at(-1)).toMatchObject({ found: 1, closed: 1, open: 1 });
    expect(r.severity).toEqual([{ name: 'critical', n: 0 }, { name: 'high', n: 1 }, { name: 'medium', n: 0 }, { name: 'low', n: 0 }]);
    await t.pm.agent.get(`${t.url}/report?days=9999`).expect(400);
  });
  it('makes a real PDF, with Bangla titles too', async () => {
    const t = await team();
    await report(t, t.tester, { title: 'বাংলা তারিখ ভুল দেখায়' });
    const res = await t.lead.agent.get(`${t.url}/report.pdf`).buffer(true).parse((r, done) => { const all: Buffer[] = []; r.on('data', (d) => all.push(d)); r.on('end', () => done(null, Buffer.concat(all))); }).expect(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.body.subarray(0, 5).toString()).toBe('%PDF-');
  });
  it('a CSV cell can never run as a formula', async () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('@SUM(A1), "x"')).toBe(`"'@SUM(A1), ""x"""`);
    expect(csvCell(null)).toBe('');
    const t = await team();
    await report(t, t.tester, { title: '=HYPERLINK("http://bad")' });
    const file = (await t.lead.agent.get(`${t.url}/bugs.csv`).expect(200)).text;
    expect(file).toContain(`"'=HYPERLINK(""http://bad"")"`);
  });
});

describe('demo data', () => {
  it('fills every page, and follows the same rules as the app', async () => {
    await fillDemoData('Demo@12345');
    const lead = await login('qa_lead');
    await pool.query(`INSERT INTO project_members SELECT id, $1 FROM projects`, [lead.id]);
    const bank = (await pool.query(`SELECT id FROM projects WHERE key = 'BANK'`)).rows[0].id, planet = (await pool.query(`SELECT id FROM projects WHERE key = 'PLANET'`)).rows[0].id;
    const release = async (project: number, name: string) => (await pool.query('SELECT id FROM releases WHERE project_id = $1 AND name = $2', [project, name])).rows[0].id;
    const check = (await lead.agent.get(`/api/projects/${bank}/releases/${await release(bank, '1.1')}/check`).expect(200)).body;
    expect(check.checks.map((c: { ok: boolean }) => c.ok)).toEqual([false, false, false, false, false]);
    expect((await lead.agent.get(`/api/projects/${planet}/releases/${await release(planet, '2.0')}/check`).expect(200)).body.ready).toBe(true);
    const work = (await lead.agent.get(`/api/projects/${bank}/work`)).body;
    for (const name of ['to_sort', 'to_check', 'drafts', 'lights']) expect(work[name].length, name).toBeGreaterThan(0);
    // Every bug has a developer when someone is fixing it, and the newest history line matches its place on the board.
    const wrong = await pool.query(
      `SELECT b.number, b.status, h.data FROM bugs b LEFT JOIN LATERAL (SELECT data FROM history WHERE bug_id = b.id AND action = 'bug.moved' ORDER BY id DESC LIMIT 1) h ON true
       WHERE (b.status IN ('fixing', 'to_check') AND b.assigned_to IS NULL) OR (b.project_id = $1 AND b.status <> 'new' AND h.data->>'to' IS DISTINCT FROM b.status)`, [bank]);
    expect(wrong.rows).toEqual([]);
  });
});
