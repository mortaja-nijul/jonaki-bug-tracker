import type { PGlite } from '@electric-sql/pglite';

/** Gives PGlite (PostgreSQL inside the browser) the same shape as the "pg" package. */
export const engine: { db?: PGlite } = {};
let queue: Promise<unknown> = Promise.resolve();

async function run(sql: string, values: unknown[] = []) {
  if (!values.length && sql.includes(';')) { await engine.db!.exec(sql); return { rows: [], rowCount: 0 }; }
  const result = await engine.db!.query<any>(sql, values, { parsers: { 20: Number, 1700: Number, 1082: (day: string) => day } });
  return { rows: result.rows, rowCount: result.fields.length ? result.rows.length : result.affectedRows ?? 0 };
}
/** There is one connection, so everyone waits for their turn. */
function turn(): Promise<() => void> {
  let release!: () => void;
  const mine = new Promise<void>((done) => { release = done; });
  const ready = queue.then(() => release);
  queue = queue.then(() => mine);
  return ready;
}
class Pool {
  async query(sql: string, values?: unknown[]) { const release = await turn(); try { return await run(sql, values); } finally { release(); } }
  async connect() { const release = await turn(); return { query: run, release }; }
  async end() {}
}
export default { Pool, types: { setTypeParser() {}, builtins: { INT8: 20, NUMERIC: 1700, DATE: 1082 } } };
