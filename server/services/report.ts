import type { Db } from '../db';

/** All numbers of the report page. Days follow the calendar in Dhaka. */
export async function makeReport(db: Db, projectId: number, days: number) {
  const rows = async (sql: string, ...values: unknown[]) => (await db.query(sql, [projectId, ...values])).rows;
  const since = `now() - make_interval(days => $2)`;
  const perDay = await rows(
    `SELECT to_char(d, 'YYYY-MM-DD') AS day,
       (SELECT count(*)::int FROM bugs WHERE project_id = $1 AND (created_at AT TIME ZONE 'Asia/Dhaka')::date = d) AS found,
       (SELECT count(*)::int FROM bugs WHERE project_id = $1 AND (done_at AT TIME ZONE 'Asia/Dhaka')::date = d) AS closed,
       (SELECT count(*)::int FROM bugs WHERE project_id = $1 AND (created_at AT TIME ZONE 'Asia/Dhaka')::date <= d AND (done_at IS NULL OR (done_at AT TIME ZONE 'Asia/Dhaka')::date > d)) AS open
     FROM (SELECT ((now() AT TIME ZONE 'Asia/Dhaka')::date - n) AS d FROM generate_series(0, $2::int - 1) n) x ORDER BY d`, days);
  const [totals] = await rows(
    `SELECT count(*) FILTER (WHERE status <> 'done')::int AS open, count(*) FILTER (WHERE created_at >= ${since})::int AS found, count(*) FILTER (WHERE done_at >= ${since})::int AS closed,
       count(*) FILTER (WHERE done_at >= ${since} AND resolution = 'fixed')::int AS fixed,
       round((avg(extract(epoch FROM done_at - created_at) / 86400) FILTER (WHERE done_at >= ${since} AND resolution = 'fixed'))::numeric, 1)::float AS fix_days,
       count(*) FILTER (WHERE done_at >= ${since} AND resolution = 'fixed' AND reopened > 0)::int AS came_back
     FROM bugs WHERE project_id = $1`, days);
  return {
    days, totals, perDay,
    severity: await rows(`SELECT s AS name, count(b.id)::int AS n FROM unnest(ARRAY['critical','high','medium','low']) WITH ORDINALITY x(s, o) LEFT JOIN bugs b ON b.severity = s AND b.project_id = $1 AND b.status <> 'done' GROUP BY s, o ORDER BY o`),
    status: await rows(`SELECT s AS name, count(b.id)::int AS n FROM unnest(ARRAY['new','confirmed','fixing','to_check']) WITH ORDINALITY x(s, o) LEFT JOIN bugs b ON b.status = s AND b.project_id = $1 GROUP BY s, o ORDER BY o`),
    areas: await rows(`SELECT coalesce(nullif(area, ''), '-') AS name, count(*)::int AS n FROM bugs WHERE project_id = $1 AND created_at >= ${since} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8`, days),
    runs: await rows(
      `SELECT r.name, l.name AS release_name, count(i.id)::int AS total, count(*) FILTER (WHERE i.result = 'passed')::int AS passed, count(*) FILTER (WHERE i.result = 'failed')::int AS failed,
         count(*) FILTER (WHERE i.result IN ('blocked', 'skipped', 'untested'))::int AS other
       FROM test_runs r JOIN releases l ON l.id = r.release_id JOIN run_items i ON i.run_id = r.id WHERE r.project_id = $1 GROUP BY r.id, l.name ORDER BY r.id DESC LIMIT 6`),
    open: await rows(
      `SELECT b.number, b.title, b.severity, b.status, u.full_name AS assigned_name FROM bugs b LEFT JOIN users u ON u.id = b.assigned_to WHERE b.project_id = $1 AND b.status <> 'done'
       ORDER BY array_position(ARRAY['critical','high','medium','low'], b.severity), b.number`),
  };
}
export type Report = Awaited<ReturnType<typeof makeReport>>;

/** One cell of a CSV file. A cell that starts like a formula gets a quote mark first, so a spreadsheet never runs it. */
export function csvCell(value: unknown): string {
  let text = value instanceof Date ? value.toISOString() : String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
export const csv = (rows: unknown[][]) => '\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n'); // the first sign tells Excel that Bangla is inside
