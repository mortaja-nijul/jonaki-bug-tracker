import type { Db } from '../db';

/** The latest result of every ready test case in one release. "untested" means nobody has run it for this release yet. */
export async function latestResults(db: Db, projectId: number, releaseId: number) {
  return (await db.query<{ case_id: number; number: number; title: string; area: string; result: string; run_item_id: number | null }>(
    `SELECT c.id AS case_id, c.number, c.title, c.area, coalesce(last.result, 'untested') AS result, last.id AS run_item_id
     FROM test_cases c LEFT JOIN LATERAL (
       SELECT i.id, i.result FROM run_items i JOIN test_runs r ON r.id = i.run_id
       WHERE i.case_id = c.id AND r.release_id = $2 AND i.result <> 'untested' ORDER BY i.done_at DESC, i.id DESC LIMIT 1) last ON true
     WHERE c.project_id = $1 AND c.status = 'ready' ORDER BY c.number`, [projectId, releaseId])).rows;
}

export type Need = { id: number; number: number; title: string; state: 'no_test' | 'failing' | 'not_run' | 'passing'; open_bugs: number; cases: { case_id: number; number: number; title: string; result: string }[] };
/** Which requirement is tested by which test, and how it went. */
export async function coverage(db: Db, projectId: number, releaseId: number): Promise<Need[]> {
  const results = new Map((await latestResults(db, projectId, releaseId)).map((r) => [r.case_id, r]));
  const needs = (await db.query(
    `SELECT q.id, q.number, q.title, coalesce(array_agg(l.case_id) FILTER (WHERE l.case_id IS NOT NULL), '{}') AS case_ids,
       (SELECT count(DISTINCT b.id)::int FROM bugs b JOIN bug_tests t ON t.bug_id = b.id JOIN run_items i ON i.id = t.run_item_id
        JOIN case_requirements x ON x.case_id = i.case_id WHERE x.requirement_id = q.id AND b.status <> 'done') AS open_bugs
     FROM requirements q LEFT JOIN case_requirements l ON l.requirement_id = q.id WHERE q.project_id = $1 GROUP BY q.id ORDER BY q.number`, [projectId])).rows;
  return needs.map(({ case_ids, ...need }) => {
    const cases = (case_ids as number[]).map((id) => results.get(id)).filter((c) => !!c).sort((a, b) => a.number - b.number);
    const has = (...list: string[]) => cases.some((c) => list.includes(c.result));
    const state = !cases.length ? 'no_test' : has('failed', 'blocked') ? 'failing' : has('untested', 'skipped') ? 'not_run' : 'passing';
    return { ...need, state, cases };
  });
}

export type Check = { rule: string; ok: boolean; value: number; limit?: number; items: { label: string; link?: string }[] };
/** The five questions to answer before software goes to real users. */
export async function releaseCheck(db: Db, project: { id: number; key: string }, release: { id: number; min_pass: number }) {
  const [needs, results] = [await coverage(db, project.id, release.id), await latestResults(db, project.id, release.id)];
  // A bug without a release could be in any release, so it counts too.
  const bugs = (await db.query(`SELECT id, number, title, severity, status FROM bugs WHERE project_id = $1 AND status <> 'done' AND (release_id = $2 OR release_id IS NULL) ORDER BY number`, [project.id, release.id])).rows;
  const bugItem = (b: { id: number; number: number; title: string }) => ({ label: `${project.key}-${b.number} ${b.title}`, link: `/bugs/${b.id}` });
  const caseItem = (c: { case_id: number; number: number; title: string }) => ({ label: `${project.key}-T${c.number} ${c.title}`, link: `/cases/${c.case_id}` });

  const noTest = needs.filter((n) => n.state === 'no_test');
  const notRun = results.filter((r) => r.result === 'untested' || r.result === 'skipped');
  const run = results.length - notRun.length;
  const passed = results.filter((r) => r.result === 'passed').length;
  // Always round down: 94.9% must not be shown as 95%.
  const passRate = run ? Math.floor((passed * 100) / run) : 0;
  const serious = bugs.filter((b) => b.severity === 'critical' || b.severity === 'high');
  const waiting = bugs.filter((b) => b.status === 'to_check');
  const checks: Check[] = [
    { rule: 'needs_tested', ok: needs.length > 0 && !noTest.length, value: noTest.length, items: noTest.map((n) => ({ label: `R${n.number} ${n.title}` })) },
    { rule: 'all_run', ok: results.length > 0 && !notRun.length, value: notRun.length, items: notRun.map(caseItem) },
    { rule: 'pass_rate', ok: run > 0 && passed * 100 >= release.min_pass * run, value: passRate, limit: release.min_pass, items: results.filter((r) => r.result === 'failed' || r.result === 'blocked').map(caseItem) },
    { rule: 'no_serious', ok: !serious.length, value: serious.length, items: serious.map(bugItem) },
    { rule: 'fixes_checked', ok: !waiting.length, value: waiting.length, items: waiting.map(bugItem) },
  ];
  return { ready: checks.every((c) => c.ok), checks, tests: { total: results.length, run, passed, pass_rate: passRate }, open_bugs: bugs.length };
}
