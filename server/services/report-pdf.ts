import PDFDocument from 'pdfkit';
import { banglaFont } from './fonts';
import type { Report } from './report';

const isBangla = (text: string) => /[\u0980-\u09FF]/.test(text);
const words: Record<string, string> = { new: 'New', confirmed: 'Confirmed', fixing: 'Fixing', to_check: 'To check', critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' };
const ink = '#1D2710', soft = '#5B6350', line = '#D9DDCB', lime = '#D3DE2B';

/** The report on paper. It is in English, and Bangla titles are shown as they were written. */
export async function reportPdf(project: { key: string; name: string }, report: Report): Promise<Uint8Array> {
  const pdf = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `${project.name} test report` } });
  const parts: Uint8Array[] = [];
  const finished = new Promise<void>((done, fail) => { pdf.on('data', (p: Uint8Array) => parts.push(p)); pdf.on('end', done); pdf.on('error', fail); });
  const texts = [project.name, ...report.open.flatMap((b) => [b.title, b.assigned_name ?? '']), ...report.runs.map((r) => r.name), ...report.areas.map((a) => a.name)];
  if (texts.some(isBangla)) pdf.registerFont('bangla', (await banglaFont()) as Buffer);
  const write = (text: string, x: number, y: number, o: PDFKit.Mixins.TextOptions & { size?: number; color?: string; bold?: boolean } = {}) =>
    pdf.font(isBangla(text) ? 'bangla' : o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(o.size ?? 10).fillColor(o.color ?? ink).text(text, x, y, { lineBreak: false, ...o });
  const cut = (text: string, width: number) => {
    pdf.font(isBangla(text) ? 'bangla' : 'Helvetica').fontSize(10);
    let short = text;
    while (short.length > 4 && pdf.widthOfString(short) > width) short = `${short.slice(0, -2).trimEnd()}…`;
    return short;
  };
  let y = 48;
  const room = (height: number) => { if (y + height > 780) { pdf.addPage(); y = 48; } };
  const heading = (text: string) => { room(60); y += 14; write(text, 48, y, { size: 13, bold: true }); y += 22; };

  write(`${project.name}: test report`, 48, y, { size: 20, bold: true }); y += 28;
  const today = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long', year: 'numeric' });
  write(`The last ${report.days} days, made on ${today} with Jonaki`, 48, y, { color: soft }); y += 30;

  const t = report.totals;
  const numbers: [string, string][] = [['Open now', String(t.open)], ['Found', String(t.found)], ['Closed', String(t.closed)], ['Days to fix', t.fix_days === null ? '-' : String(t.fix_days)], ['Came back', String(t.came_back)]];
  numbers.forEach(([label, value], i) => { const x = 48 + i * 101; write(value, x, y, { size: 22, bold: true }); write(label, x, y + 27, { color: soft }); });
  y += 48;

  heading('Open bugs by severity');
  const most = Math.max(1, ...report.severity.map((s) => s.n));
  for (const s of report.severity) {
    write(words[s.name], 48, y);
    if (s.n) pdf.rect(120, y - 1, (s.n / most) * 340, 11).fill(lime);
    write(String(s.n), 128 + (s.n / most) * 340, y); y += 18;
  }
  heading('Latest test runs');
  const columns = (cells: string[], xs: number[], color = ink) => cells.forEach((c, i) => write(c, xs[i], y, { color }));
  const rule = () => pdf.moveTo(48, y + 14).lineTo(547, y + 14).strokeColor(line).lineWidth(0.7).stroke();
  columns(['Run', 'Release', 'Passed', 'Failed', 'Other', 'Tests'], [48, 290, 360, 410, 460, 510], soft); rule(); y += 20;
  for (const r of report.runs) { room(20); columns([cut(r.name, 230), cut(r.release_name, 60), String(r.passed), String(r.failed), String(r.other), String(r.total)], [48, 290, 360, 410, 460, 510]); rule(); y += 20; }

  heading(`Open bugs (${report.open.length})`);
  columns(['Bug', 'Title', 'Severity', 'Status', 'Developer'], [48, 110, 340, 400, 465], soft); rule(); y += 20;
  for (const b of report.open) {
    room(20);
    columns([`${project.key}-${b.number}`, cut(b.title, 222), words[b.severity], words[b.status], cut(b.assigned_name ?? '-', 82)], [48, 110, 340, 400, 465]); rule(); y += 20;
  }
  pdf.end();
  await finished;
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => { all.set(p, at); return at + p.length; }, 0);
  return all;
}
