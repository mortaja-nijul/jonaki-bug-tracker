import type { Db } from '../db';
import { badRequest } from '../errors';
import type { User } from '../middleware';
import { requireMember, requireRelease } from './bugs';
import { notify, record } from './records';
import { readResults } from './result-file';

export async function startRun(db: Db, user: User, project: { id: number }, run: { name: string; environment: string; releaseId: number; caseIds: number[]; testerIds: number[] }) {
  const release = await requireRelease(db, project.id, run.releaseId);
  if (release.status === 'released') throw badRequest('This release is already out. Choose an open release.');
  for (const tester of run.testerIds) await requireMember(db, project.id, tester, ['tester', 'qa_lead'], 'Choose testers from this project.');
  const cases = (await db.query(`SELECT id, title, before_start, steps FROM test_cases WHERE project_id = $1 AND status = 'ready' AND id = ANY($2) ORDER BY area, number`, [project.id, run.caseIds])).rows;
  if (cases.length !== new Set(run.caseIds).size) throw badRequest('Only ready test cases can be used.');
  const id: number = (await db.query('INSERT INTO test_runs (project_id, release_id, name, environment, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [project.id, run.releaseId, run.name, run.environment, user.id])).rows[0].id;
  // The tests are shared out one by one, like cards.
  for (const [i, c] of cases.entries()) {
    await db.query('INSERT INTO run_items (run_id, case_id, title, before_start, steps, assigned_to) VALUES ($1, $2, $3, $4, $5, $6)',
      [id, c.id, c.title, c.before_start, JSON.stringify(c.steps), run.testerIds[i % run.testerIds.length]]);
  }
  await record(db, { projectId: project.id, userId: user.id, action: 'run.started', data: { name: run.name, tests: cases.length } });
  await notify(db, run.testerIds, user.id, 'tests_for_you', { name: run.name }, `/runs/${id}`);
  return { id };
}

/**
 * Brings in a file from an automated test tool. A result belongs to a test case when
 * the names are the same, or when the test name contains the case number, such as BANK-T12.
 */
export async function importResults(db: Db, userId: number | null, project: { id: number; key: string }, input: { xml: string; name: string; environment: string; releaseId: number }) {
  const results = readResults(input.xml);
  const release = await requireRelease(db, project.id, input.releaseId);
  if (release.status === 'released') throw badRequest('This release is already out. Choose an open release.');
  const cases = (await db.query(`SELECT id, number, title, before_start, steps, automation_key FROM test_cases WHERE project_id = $1 AND status = 'ready'`, [project.id])).rows;
  const worst = { failed: 3, passed: 2, skipped: 1 };
  const matched = new Map<number, (typeof results)[number]>();
  const unknown: string[] = [];
  for (const r of results) {
    const number = Number(r.name.match(new RegExp(`\\b${project.key}-T(\\d+)\\b`))?.[1]);
    const found = cases.find((c) => c.automation_key === r.name) ?? cases.find((c) => c.number === number);
    if (!found) { unknown.push(r.name); continue; }
    // Two results for one test case: one failure means it failed.
    const before = matched.get(found.id);
    if (!before || worst[r.result] > worst[before.result]) matched.set(found.id, r);
  }
  if (!matched.size) throw badRequest('None of these results belong to a ready test case. Put the case number in the test name, such as ' + `${project.key}-T1.`);
  const id: number = (await db.query(
    `INSERT INTO test_runs (project_id, release_id, name, environment, source, status, created_by, closed_at) VALUES ($1, $2, $3, $4, 'automatic', 'closed', $5, now()) RETURNING id`,
    [project.id, input.releaseId, input.name, input.environment, userId])).rows[0].id;
  for (const [caseId, r] of matched) {
    const c = cases.find((x) => x.id === caseId);
    await db.query('INSERT INTO run_items (run_id, case_id, title, before_start, steps, result, note, done_by, done_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())',
      [id, caseId, c.title, c.before_start, JSON.stringify(c.steps), r.result, r.note, userId]);
  }
  const failed = [...matched.values()].filter((r) => r.result === 'failed').length;
  await record(db, { projectId: project.id, userId, action: 'results.imported', data: { name: input.name, tests: matched.size, failed } });
  return { id, matched: matched.size, failed, unknown: unknown.slice(0, 50), unknownCount: unknown.length };
}
