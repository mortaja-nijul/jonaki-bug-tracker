import { PGlite } from '@electric-sql/pglite';
import { createApp } from '../../server/app';
import { inTransaction } from '../../server/db';
import { fillDemoData } from '../../server/demo-data';
import { handleErrors } from '../../server/middleware';
import tables from '../../server/migrations/001_init.sql?raw';
import { engine } from './pg';

export type Answer = { status: number; body: any };

async function file(name: string) {
  const res = await fetch(new URL(name, document.baseURI));
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return res;
}
/** Starts PostgreSQL in the browser and fills it with the demo data. */
async function start() {
  const [main, init, data] = await Promise.all([file('db/pglite.wasm'), file('db/initdb.wasm'), file('db/start.json')]);
  const [pgliteWasmModule, initdbWasmModule, fsBundle] = await Promise.all([
    main.arrayBuffer().then(WebAssembly.compile), init.arrayBuffer().then(WebAssembly.compile),
    data.json().then(({ data }) => new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]))]);
  engine.db = await PGlite.create({ pgliteWasmModule, initdbWasmModule, fsBundle } as any);
  await inTransaction((db) => db.query(tables));
  await fillDemoData(process.env.DEMO_PASSWORD!);
  return createApp() as any;
}
const started = start();

async function run(method: string, path: string, body?: unknown) {
  const app = await started;
  const url = new URL(`/api${path}`, 'http://preview');
  const answer: Answer & { file?: BlobPart; name?: string; type?: string } = { status: 200, body: {} };
  const req = { method, path: url.pathname, baseUrl: '', query: Object.fromEntries(url.searchParams), body: JSON.parse(JSON.stringify(body ?? {})), params: {}, ip: '127.0.0.1', get: () => undefined };
  const res: any = {
    done: false, status(code: number) { answer.status = code; return res; }, json(value: unknown) { answer.body = JSON.parse(JSON.stringify(value)); res.done = true; }, clearCookie: () => res,
    type(t: string) { answer.type = t; return res; }, attachment(n: string) { answer.name = n; return res; }, send(f: BlobPart) { answer.file = f; res.done = true; },
  };
  try { await app.run(req, res); } catch (error) { handleErrors(error, req as any, res, () => {}); }
  return answer;
}
export const transport = (method: string, path: string, body?: unknown): Promise<Answer> => run(method, path, body);

export async function download(path: string) {
  const answer = await run('GET', path);
  if (!answer.file) throw new Error(answer.body.error);
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([answer.file], { type: answer.type })), download: answer.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
