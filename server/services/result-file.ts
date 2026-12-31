import { badRequest } from '../errors';

export type AutoResult = { name: string; result: 'passed' | 'failed' | 'skipped'; note: string };

const marks: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const plain = (text: string) => text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, name: string) => {
  if (name[0] !== '#') return marks[name] ?? all;
  const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});
function attributes(text: string) {
  const found: Record<string, string> = {};
  for (const [, name, a, b] of text.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) found[name] = plain(a ?? b ?? '');
  return found;
}

/**
 * Reads a JUnit XML file. Playwright, Vitest, pytest, JUnit and most other test tools can write one.
 * It is read piece by piece. Files that try to load other files (DOCTYPE, ENTITY) are refused.
 */
export function readResults(xml: string): AutoResult[] {
  if (/<!(DOCTYPE|ENTITY)/i.test(xml)) throw badRequest('This file has parts that are not safe to read.');
  const results: AutoResult[] = [];
  let open: AutoResult | null = null;
  const tags = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
  let inside = false; // inside <failure> or <error>
  for (const [, cdata, closing, tag, rest, self, text] of xml.matchAll(tags)) {
    if (inside && open && (cdata || text?.trim())) { open.note = `${open.note}\n${cdata ?? plain(text)}`.trim(); continue; }
    if (!tag) continue;
    if (tag === 'testcase') {
      if (closing) { open = null; continue; }
      const { classname, name = '' } = attributes(rest);
      const item: AutoResult = { name: classname ? `${classname} › ${name}` : name, result: 'passed', note: '' };
      if (!item.name) continue;
      results.push(item);
      open = self ? null : item;
    } else if (open && (tag === 'failure' || tag === 'error')) {
      inside = !closing && !self;
      if (!closing) { open.result = 'failed'; open.note = attributes(rest).message ?? ''; }
    } else if (open && tag === 'skipped' && !closing) open.result = 'skipped';
  }
  if (!results.length) throw badRequest('No test results were found. Choose a JUnit XML file.');
  for (const r of results) r.note = r.note.slice(0, 1000);
  return results;
}
