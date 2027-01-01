import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { menus } from '../client/src/App';
import { bangla, banglaErrors, banglaWords } from '../client/src/bangla';
import { sentences as alertSentences } from '../client/src/pages/Alerts';
import { sentences as historySentences } from '../client/src/pages/history';
import { does } from '../client/src/pages/Login';
import { meaning } from '../client/src/pages/NewBug';
import { questions as releaseQuestions } from '../client/src/pages/Release';
import { names, questions } from '../client/src/pages/steps';
import { bugLists } from '../client/src/pages/Work';

const read = (folder: string) => readdirSync(path.resolve(folder), { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('bangla.ts')).map((f) => readFileSync(path.resolve(folder, f), 'utf8')).join('\n');

it('every sentence on every page has a Bangla version', () => {
  const code = read('client/src');
  const used = [...code.matchAll(/\bt\('([^']+)'/g)].map((m) => m[1]);
  // t(yes ? 'one' : 'two')
  for (const [, inside] of code.matchAll(/\bt\(([^()]*\?[^()]*)\)/g)) used.push(...[...inside.matchAll(/'([^']+)'/g)].map((m) => m[1]));
  const tables = [menus, does, meaning, names, questions, releaseQuestions, alertSentences, historySentences].flatMap((x) => Object.values(x)).flat().map((x: any) => (typeof x === 'string' ? x : x.label));
  used.push(...tables, ...bugLists.flatMap(([, title, empty]) => [title, empty]), 'Board', 'List', 'It fails', 'I cannot test it', 'Skip it', 'Written by', 'Automated test', 'Requirement', 'State', 'Open bugs', 'Open now', 'Days to fix a bug', 'Came back after a fix');
  expect(used.length).toBeGreaterThan(350);
  expect([...new Set(used)].filter((text) => !bangla[text])).toEqual([]);
});
it('keeps every {value} in the Bangla sentence', () => {
  const values = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const [en, bn] of Object.entries(bangla)) expect(values(bn), en).toEqual(values(en));
});
it('every error of the server has a Bangla version', () => {
  const code = read('server').replace(/console\.\w+\(.*|throw new Error\(.*/g, '');
  const errors = [...code.matchAll(/'([A-Z][^'\n]{5,}\.)'/g)].map((m) => m[1]).filter((e) => !e.includes('Exception'));
  for (const [, what] of code.matchAll(/notFound\('([^']+)'\)/g)) errors.push(`${what} not found.`);
  const forRobots = ['The project key is not correct.', 'There is no release with this name.']; // no person ever sees these
  const demo = readFileSync(path.resolve('server/demo-data.ts'), 'utf8');
  expect(errors.length).toBeGreaterThan(60);
  expect([...new Set(errors)].filter((e) => !banglaErrors[e] && !forRobots.includes(e) && !demo.includes(e))).toEqual([]);
});
it('every word from the database has a Bangla version', () => {
  const sql = readFileSync(path.resolve('server/migrations/001_init.sql'), 'utf8');
  const words = [...sql.matchAll(/IN \(([^)]+)\)/g)].flatMap((m) => [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1])).filter((w) => !['manual', 'automatic'].includes(w));
  expect(words.filter((w) => !banglaWords[w])).toEqual([]);
});
