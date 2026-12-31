import { inTransaction, type Db } from './db';
import type { Resolution, Status } from './services/bugs';
import { hash } from './routes/auth';

/** Made-up people testing Bank of North Bengal, my own demo bank. The bugs are made up too. */
const people = [
  ['Sharmin Sultana', 'project_manager'], ['Nabila Karim', 'qa_lead'], ['Tania Akter', 'tester'], ['Jubayer Alam', 'tester'],
  ['Fahim Chowdhury', 'developer'], ['Ruma Das', 'developer'], ['Kamal Uddin', 'client'], ['Arif Mahmud', 'admin'],
] as const;

const needs = [
  'A customer can log in with a password and a code', 'A transfer moves the money once, and only once', 'Every transaction sends one alert',
  'A cheque with a changed amount is refused', 'A credit card bill shows the right minimum payment', 'Monthly savings (DPS) take money on the right day',
  'A second person approves large cash', 'The app works in Bangla and English', 'A customer can lock the account in an emergency', 'A statement can be saved as a PDF',
];

type Case = [title: string, area: string, priority: string, before: string, steps: [string, string][], needs: number[], automated?: string];
const cases: Case[] = [
  ['Log in with the right password', 'Login', 'high', 'A customer login exists.', [['Open the login page', 'Email and password boxes are there'], ['Write the right email and password, then press Log in', 'The home page opens']], [1], 'login.spec › customer can log in'],
  ['Five wrong passwords lock the login', 'Login', 'high', 'A customer login exists.', [['Write a wrong password five times', 'Each time a clear message is shown'], ['Write the right password', 'Login is refused for 15 minutes']], [1], 'login.spec › locks after five wrong tries'],
  ['Log in with a code from the phone', 'Login', 'medium', 'Two-step login is on.', [['Log in with the password', 'The app asks for a code'], ['Write the code from the phone', 'The home page opens']], [1]],
  ['Send money to another account', 'Transfers', 'high', 'The account has ৳ 10,000.', [['Open Send money and choose a saved person', 'Name and last digits are shown'], ['Send ৳ 1,000 with the PIN', 'A receipt is shown'], ['Open the account', 'The balance is ৳ 9,000']], [2], 'transfer.spec › moves the money'],
  ['Press Send twice on a slow connection', 'Transfers', 'high', 'Slow the network to 3G.', [['Fill in a transfer of ৳ 500', ''], ['Press Send two times quickly', 'Only one receipt is shown'], ['Open the account', 'Only ৳ 500 is gone']], [2], 'transfer.spec › same request twice'],
  ['Send more than the balance', 'Transfers', 'high', 'The account has ৳ 100.', [['Send ৳ 101', 'The app refuses and says why'], ['Open the account', 'The balance is still ৳ 100']], [2], 'transfer.spec › refuses more than the balance'],
  ['A new person gets a lower limit on the first day', 'Transfers', 'medium', 'Add a new person today.', [['Send ৳ 25,000 to the new person', 'The transfer waits for a safety check']], [2]],
  ['Alert after a transfer', 'Alerts', 'medium', '', [['Send ৳ 200', ''], ['Open Alerts', 'There is one alert with amount, number and balance']], [3], 'alerts.spec › one alert for one transfer'],
  ['Alert after cash at the counter', 'Alerts', 'medium', 'Log in as teller in a second window.', [['Put ৳ 2,000 into the account at the counter', ''], ['Open Alerts as the customer', 'There is one alert with a receipt number']], [3]],
  ['Pay a cheque with the right amount', 'Cheques', 'high', 'The customer told the bank about cheque 1000001.', [['Open Cheques as teller and write the cheque number', 'The cheque is found'], ['Pay the amount on the cheque', 'The cheque is paid']], [4]],
  ['Pay a cheque with a changed amount', 'Cheques', 'high', 'The customer told the bank about cheque 1000002.', [['Write an amount that is ৳ 1 higher', 'The cheque is refused'], ['Open Alerts as the customer', 'An alert says that the amount does not match']], [4]],
  ['Smallest payment on a card bill', 'Cards', 'high', 'The card has a bill of ৳ 8,000.', [['Open the bill', 'The smallest payment is ৳ 500'], ['Pay ৳ 499', 'The app says that it is too little']], [5]],
  ['Lock and unlock a debit card', 'Cards', 'medium', 'The customer has a debit card.', [['Turn the card off', 'The card shows Locked'], ['Pay in a shop', 'The payment is refused'], ['Turn it on again', 'Payments work']], [9], 'cards.spec › lock and unlock'],
  ['Monthly savings on the last day of February', 'Savings', 'medium', 'A plan that takes money on day 31.', [['Move the bank to 28 February', 'Money is taken on 28 February'], ['Move the bank to 31 March', 'Money is taken on 31 March']], [6]],
  ['Not enough money for monthly savings', 'Savings', 'medium', 'The account has less than one deposit.', [['Move the bank to the payment day', 'Nothing is taken'], ['Open Alerts', 'An alert explains what happens next']], [6]],
  ['Large cash waits for the manager', 'Cash desk', 'high', 'Log in as teller.', [['Take in ৳ 1,50,000', 'The deposit waits'], ['Approve it as manager', 'The balance changes']], [7], 'cash.spec › large cash needs a manager'],
  ['A teller cannot approve their own cash', 'Cash desk', 'high', '', [['Take in ৳ 1,50,000 as teller', 'The deposit waits'], ['Try to open Approvals as the same teller', 'The page is not there']], [7]],
  ['Every page in Bangla', 'Language', 'medium', '', [['Press বাংলা', 'All words change'], ['Open every page in the menu', 'No English word is left, except names']], [8]],
  ['Bangla numbers in amounts and dates', 'Language', 'low', 'The language is Bangla.', [['Open the account', 'Amounts look like ৳ ১,০০০'], ['Look at the dates', 'Dates use Bangla months']], [8]],
  ['Emergency lock stops everything', 'Security', 'high', '', [['Press Lock my account', 'The app asks again'], ['Say yes', 'The account shows Locked'], ['Try to send money', 'It is refused']], [9], 'security.spec › emergency lock'],
];
/** Written, but not approved yet. */
const drafts: Case[] = [
  ['Log out on every other device', 'Security', 'medium', 'Log in on two browsers.', [['Change the password in the first browser', ''], ['Reload the second browser', 'The login page opens']], [1]],
  ['Recharge a phone with a wrong number', 'Payments', 'low', '', [['Write a phone number with 10 digits', 'The app says that it needs 11']], []],
];

type Sample = {
  title: string; area: string; severity: string; priority?: string; by: number; dev?: number; release?: '1.0' | '1.1'; found: number; status: Status; resolution?: Resolution; done?: number; reopened?: number;
  steps: string; expected: string; actual: string; environment?: string; fix?: string; says?: [who: number, text: string, forClient?: boolean][]; sameAs?: number; test?: number;
};
const [PM, LEAD, TANIA, JUBAYER, FAHIM, RUMA, CLIENT] = [0, 1, 2, 3, 4, 5, 6];
const bugs: Sample[] = [
  { title: 'Login page is empty after the session ends', area: 'Login', severity: 'high', by: TANIA, dev: FAHIM, release: '1.0', found: 41, status: 'done', resolution: 'fixed', done: 37, fix: 'The page now opens the login form when the session is over.', steps: '1. Log in\n2. Wait 15 minutes\n3. Press any button', expected: 'The login form opens', actual: 'A white page' },
  { title: 'Statement PDF shows boxes instead of Bangla letters', area: 'Accounts', severity: 'medium', by: JUBAYER, dev: RUMA, release: '1.0', found: 38, status: 'done', resolution: 'fixed', done: 33, fix: 'Added a font with Bangla letters.', steps: '1. Open an account with a Bangla name\n2. Press PDF', expected: 'The name can be read', actual: 'Empty boxes' },
  { title: 'Alert is sent two times after cash deposit', area: 'Alerts', severity: 'medium', by: TANIA, dev: FAHIM, release: '1.0', found: 35, status: 'done', resolution: 'fixed', done: 27, reopened: 1, fix: 'The approval no longer writes a second alert.', steps: '1. Put ৳ 1,50,000 in at the counter\n2. Approve it', expected: 'One alert', actual: 'Two alerts with the same number' },
  { title: 'Teller can open the approvals page by its address', area: 'Cash desk', severity: 'critical', by: LEAD, dev: RUMA, release: '1.0', found: 33, status: 'done', resolution: 'fixed', done: 31, fix: 'The server now checks the role, not only the menu.', steps: '1. Log in as teller\n2. Write /approvals in the address bar', expected: 'No access', actual: 'The page opens' },
  { title: 'Interest is not shown on the savings page', area: 'Savings', severity: 'low', by: CLIENT, release: '1.0', found: 30, status: 'done', resolution: 'not_a_bug', done: 29, steps: '1. Open Savings on the first day', expected: 'I see my interest', actual: 'It says ৳ 0', says: [[LEAD, 'Interest is added two times a year, so it is ৳ 0 on the first day. The page will explain this in the next release.', true]] },
  { title: 'Search for an account is slow', area: 'Accounts', severity: 'low', by: JUBAYER, release: '1.0', found: 28, status: 'done', resolution: 'wont_fix', done: 25, steps: '1. Search for "a"', expected: 'Less than one second', actual: 'Two seconds with 50,000 accounts' },
  { title: 'Card PIN box accepts letters', area: 'Cards', severity: 'high', by: TANIA, dev: RUMA, release: '1.0', found: 26, status: 'done', resolution: 'fixed', done: 23, fix: 'Only five digits can be written now.', steps: '1. Open Cards\n2. Write "abcde" as PIN', expected: 'Only digits', actual: 'Letters are accepted, then an error comes' },
  { title: 'Transfer is sent twice on a slow connection', area: 'Transfers', severity: 'critical', by: JUBAYER, dev: FAHIM, release: '1.1', found: 12, status: 'fixing', reopened: 1, test: 5, steps: 'Slow the network to 3G.\n1. Fill in a transfer of ৳ 500\n2. Press Send two times quickly\n3. Open the account', expected: 'Only one receipt is shown\nOnly ৳ 500 is gone', actual: 'Two receipts, and ৳ 1,000 is gone', environment: 'Chrome, Windows 11',
    says: [[FAHIM, 'Each request needs its own key, so the server can see that it is the same one.'], [JUBAYER, 'Tested again. It still happens when I open the page in two tabs.'], [FAHIM, 'You are right. The key was made for each tab. I will move it to the form.']] },
  { title: 'Wrong date on the Bangla statement', area: 'Language', severity: 'medium', by: TANIA, dev: RUMA, release: '1.1', found: 11, status: 'to_check', fix: 'Dates now use the time in Dhaka.', test: 19, steps: '1. Press বাংলা\n2. Open the statement after 6 pm', expected: 'The date of today', actual: 'The date of yesterday', environment: 'Firefox, Windows 11' },
  { title: 'Smallest payment on a card bill is one taka too low', area: 'Cards', severity: 'high', by: JUBAYER, dev: FAHIM, release: '1.1', found: 9, status: 'to_check', fix: 'The amount is now rounded up, not down.', test: 12, steps: 'The card has a bill of ৳ 10,010.\n1. Open the bill', expected: '৳ 501', actual: '৳ 500' },
  { title: 'Savings plan takes money on 1 March instead of 28 February', area: 'Savings', severity: 'high', by: LEAD, dev: RUMA, release: '1.1', found: 8, status: 'confirmed', test: 14, steps: 'A plan that takes money on day 31.\n1. Move the bank to 28 February', expected: 'Money is taken on 28 February', actual: 'Money is taken on 1 March' },
  { title: 'Logout button is hidden on a small tablet', area: 'Login', severity: 'low', by: TANIA, release: '1.1', found: 8, status: 'confirmed', steps: '1. Open the app on a tablet, 768 wide\n2. Look for Log out', expected: 'The button is there', actual: 'It is outside the screen' },
  { title: 'Cheque number can start with a space', area: 'Cheques', severity: 'low', by: JUBAYER, dev: RUMA, release: '1.1', found: 7, status: 'fixing', steps: '1. Open Cheques as teller\n2. Write " 1000001"', expected: 'The space is ignored', actual: 'Cheque not found' },
  { title: 'Money is sent twice when I press Send two times', area: 'Transfers', severity: 'high', by: CLIENT, release: '1.1', found: 6, status: 'done', resolution: 'duplicate', done: 5, sameAs: 8, steps: '1. Send money on mobile data\n2. Press Send again because nothing happens', expected: 'The money goes once', actual: 'It went two times', says: [[LEAD, 'Thank you. We found this one too, and it is being fixed now.', true]] },
  { title: 'Alert says "undefined" when the shop has no name', area: 'Alerts', severity: 'medium', by: TANIA, release: '1.1', found: 5, status: 'confirmed', steps: '1. Pay by debit card in a shop without a name', expected: 'A short text such as "a shop"', actual: 'The alert says "undefined"' },
  { title: 'Statement opens without the last transaction', area: 'Accounts', severity: 'medium', by: CLIENT, release: '1.1', found: 3, status: 'new', steps: '1. Send money\n2. Open the statement at once', expected: 'The transfer is there', actual: 'I must open it again to see it' },
  { title: 'Bangla numbers are cut on the home page', area: 'Language', severity: 'low', by: JUBAYER, release: '1.1', found: 2, status: 'new', steps: '1. Press বাংলা\n2. Look at a balance above ৳ ১,০০,০০,০০০', expected: 'The full number', actual: 'The last two digits are cut' },
  { title: 'Manager sees no message after approving cash', area: 'Cash desk', severity: 'low', by: PM, release: '1.1', found: 1, status: 'new', steps: '1. Approve a large deposit', expected: 'A short message', actual: 'The line only goes away' },
];

const second = {
  needs: ['The 3D planet turns smoothly', 'The score changes when a slider moves'],
  cases: [
    ['Turn the planet with the mouse', '3D view', 'high', '', [['Drag the planet', 'It turns without waiting']], [1]],
    ['Move the water slider', 'Score', 'high', '', [['Move the slider to 0%', 'The score goes down'], ['Move it to 70%', 'The score goes up']], [2]],
  ] as Case[],
};

export async function fillDemoData(password: string) {
  const secret = await hash(password);
  await inTransaction(async (db) => {
    const ids: number[] = [];
    for (const [name, role] of people) {
      ids.push((await db.query('INSERT INTO users (full_name, email, password_hash, role, is_demo) VALUES ($1, $2, $3, $4, true) RETURNING id', [name, `${name.split(' ')[0].toLowerCase()}@jonaki.demo`, secret, role])).rows[0].id);
    }
    await fillBank(db, ids);
    await fillPlanets(db, ids);
  });
}

const one = async (db: Db, sql: string, values: unknown[]) => (await db.query(sql, values)).rows[0].id as number;
const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
const dayFromNow = (days: number) => ago(-days).toISOString().slice(0, 10);

async function addProject(db: Db, key: string, name: string, description: string, memberIds: number[], needTitles: string[], list: Case[], writer: number, notReady = 0) {
  const project = await one(db, 'INSERT INTO projects (key, name, description, next_need, next_case) VALUES ($1, $2, $3, $4, $5) RETURNING id', [key, name, description, needTitles.length + 1, list.length + 1]);
  for (const id of memberIds) await db.query('INSERT INTO project_members VALUES ($1, $2)', [project, id]);
  const needIds: number[] = [], caseIds: number[] = [];
  for (const [i, title] of needTitles.entries()) needIds.push(await one(db, 'INSERT INTO requirements (project_id, number, title) VALUES ($1, $2, $3) RETURNING id', [project, i + 1, title]));
  for (const [i, [title, area, priority, before, steps, linked, automated]] of list.entries()) {
    caseIds.push(await one(db, 'INSERT INTO test_cases (project_id, number, title, area, priority, before_start, steps, status, automation_key, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id',
      [project, i + 1, title, area, priority, before, JSON.stringify(steps.map(([action, expected]) => ({ action, expected }))), i >= list.length - notReady ? 'draft' : 'ready', automated ?? null, writer]));
    for (const n of linked) await db.query('INSERT INTO case_requirements VALUES ($1, $2)', [caseIds[i], needIds[n - 1]]);
  }
  return { project, caseIds };
}

type Done = [result: string, note?: string];
async function addRun(db: Db, run: { project: number; release: number; name: string; environment: string; source?: string; closed?: boolean; days: number; by: number }, items: { caseId: number; tester: number | null; done?: Done }[]) {
  const id = await one(db, 'INSERT INTO test_runs (project_id, release_id, name, environment, source, status, created_by, created_at, closed_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id',
    [run.project, run.release, run.name, run.environment, run.source ?? 'manual', run.closed ? 'closed' : 'open', run.by, ago(run.days), run.closed ? ago(run.days - 1) : null]);
  const itemIds = new Map<number, number>();
  for (const { caseId, tester, done } of items) {
    itemIds.set(caseId, await one(db, `INSERT INTO run_items (run_id, case_id, title, before_start, steps, assigned_to, result, note, done_by, done_at)
      SELECT $1, id, title, before_start, steps, $3, $4, $5, $6, $7 FROM test_cases WHERE id = $2 RETURNING id`,
    [id, caseId, tester, done?.[0] ?? 'untested', done?.[1] ?? '', done ? tester ?? run.by : null, done ? ago(run.days - 0.5) : null]));
  }
  return itemIds;
}

async function fillBank(db: Db, ids: number[]) {
  const all = [...cases, ...drafts];
  const { project, caseIds } = await addProject(db, 'BANK', 'Bank of North Bengal', 'A demo bank with nine roles, cards, loans, savings and cheques.', ids.slice(0, 7), needs, all, ids[TANIA], drafts.length);
  const old = await one(db, `INSERT INTO releases (project_id, name, due_on, status, decided_by, decided_at, decision_note) VALUES ($1, '1.0', $2, 'released', $3, $4, 'All checks were green.') RETURNING id`, [project, dayFromNow(-21), ids[PM], ago(21)]);
  const next = await one(db, `INSERT INTO releases (project_id, name, due_on) VALUES ($1, '1.1', $2) RETURNING id`, [project, dayFromNow(9)]);
  const ready = caseIds.slice(0, cases.length);
  const tester = (i: number) => ids[i % 2 ? JUBAYER : TANIA];

  await addRun(db, { project, release: old, name: 'Full test before 1.0', environment: 'Chrome and Firefox, Windows 11', closed: true, days: 24, by: ids[LEAD] }, ready.map((caseId, i) => ({ caseId, tester: tester(i), done: ['passed'] })));
  const robot = cases.flatMap((c, i) => (c[6] ? [i] : []));
  await addRun(db, { project, release: next, name: 'Automated tests, night build', environment: 'Chrome, Linux', source: 'automatic', closed: true, days: 4, by: ids[LEAD] },
    robot.map((i) => ({ caseId: ready[i], tester: null, done: i === 4 ? ['failed', 'Expected 1 transfer, but found 2'] : ['passed'] })));
  const results: Record<number, Done> = {
    3: ['passed'], 5: ['failed', 'Two receipts, and ৳ 1,000 is gone'], 7: ['passed'], 9: ['passed'], 10: ['passed'], 11: ['passed'],
    12: ['failed', 'It says ৳ 500, but 5% of the bill is ৳ 501'], 14: ['failed', 'Money is taken on 1 March'], 15: ['passed'], 19: ['failed', 'The date is one day behind'],
  };
  const byHand = [3, 5, 7, 9, 10, 11, 12, 14, 15, 17, 18, 19, 20];
  const items = await addRun(db, { project, release: next, name: 'First round for 1.1', environment: 'Chrome, Windows 11', days: 3, by: ids[LEAD] },
    byHand.map((n, i) => ({ caseId: ready[n - 1], tester: tester(i), done: results[n] })));

  const bugIds: number[] = [];
  for (const [i, b] of bugs.entries()) {
    const last = b.done ?? Math.max(0.1, b.status === 'new' ? b.found : b.found / 3);
    const id = await one(db,
      `INSERT INTO bugs (project_id, number, title, steps, expected, actual, environment, area, severity, priority, status, resolution, duplicate_of, release_id, reported_by, assigned_to, fixed_by, reopened, created_at, updated_at, done_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21) RETURNING id`,
      [project, i + 1, b.title, b.steps, b.expected, b.actual, b.environment ?? 'Chrome, Windows 11', b.area, b.severity, b.priority ?? (b.severity === 'critical' ? 'high' : b.severity), b.status, b.resolution ?? null,
        b.sameAs ? bugIds[b.sameAs - 1] : null, b.release === '1.0' ? old : next, ids[b.by], b.dev === undefined ? null : ids[b.dev], b.fix && b.dev !== undefined ? ids[b.dev] : null, b.reopened ?? 0, ago(b.found), ago(last), b.done === undefined ? null : ago(b.done)]);
    bugIds.push(id);
    if (b.test) await db.query('INSERT INTO bug_tests VALUES ($1, $2)', [id, items.get(ready[b.test - 1])]);

    // The steps between "reported" and now, spread over the time that has passed.
    const moves: [who: number, data: object][] = [];
    if (b.status !== 'new' && b.resolution !== 'duplicate' && b.resolution !== 'not_a_bug') moves.push([LEAD, { from: 'new', to: 'confirmed' }]);
    if (b.dev !== undefined && b.status !== 'confirmed') moves.push([b.dev, { from: 'confirmed', to: 'fixing' }]);
    if (b.reopened) moves.push([b.dev!, { from: 'fixing', to: 'to_check', note: 'Ready to test.' }], [b.by, { from: 'to_check', to: 'fixing', note: 'It still happens.' }]);
    if (b.fix) moves.push([b.dev!, { from: 'fixing', to: 'to_check', note: b.fix }]);
    if (b.resolution) moves.push([b.resolution === 'fixed' ? b.by : b.resolution === 'wont_fix' ? PM : LEAD, { from: b.resolution === 'fixed' ? 'to_check' : b.resolution === 'wont_fix' ? 'confirmed' : 'new', to: 'done', resolution: b.resolution }]);
    const line = (who: number, action: string, data: object, when: number) => db.query('INSERT INTO history (project_id, bug_id, user_id, action, data, created_at) VALUES ($1, $2, $3, $4, $5, $6)', [project, id, ids[who], action, data, ago(when)]);
    await line(b.by, 'bug.reported', {}, b.found);
    for (const [n, [who, data]] of moves.entries()) await line(who, 'bug.moved', data, b.found - ((b.found - last) * (n + 1)) / moves.length);
    for (const [n, [who, text, forClient]] of (b.says ?? []).entries()) {
      await db.query('INSERT INTO bug_comments (bug_id, user_id, body, for_client, created_at) VALUES ($1, $2, $3, $4, $5)', [id, ids[who], text, forClient ?? false, ago(b.found - ((b.found - last) * (n + 1)) / (b.says!.length + 1))]);
    }
  }
  await db.query('UPDATE projects SET next_bug = $2 WHERE id = $1', [project, bugs.length + 1]);

  const tell = (who: number, kind: string, n: number, days: number) => db.query('INSERT INTO notifications (user_id, kind, data, link, created_at) VALUES ($1, $2, $3, $4, $5)',
    [ids[who], kind, { bug: `BANK-${n}`, title: bugs[n - 1].title }, `/bugs/${bugIds[n - 1]}`, ago(days)]);
  await tell(LEAD, 'new_bug', 16, 3); await tell(LEAD, 'new_bug', 17, 2); await tell(LEAD, 'new_bug', 18, 1);
  await tell(TANIA, 'ready_to_check', 9, 3.7); await tell(JUBAYER, 'ready_to_check', 10, 3);
  await tell(FAHIM, 'still_broken', 8, 4); await tell(RUMA, 'given_to_you', 11, 2.7); await tell(CLIENT, 'closed', 14, 5); await tell(PM, 'comment', 8, 4);
  await db.query(`UPDATE notifications SET data = data || '{"name": "Fahim Chowdhury"}' WHERE kind = 'comment'`);
}

/** A second, small project. Tania and Fahim are not in it, so they never see it. */
async function fillPlanets(db: Db, ids: number[]) {
  const team = [PM, LEAD, JUBAYER, RUMA].map((i) => ids[i]);
  const { project, caseIds } = await addProject(db, 'PLANET', 'Exoplanet Builder', 'Design a planet in 3D and see if life could survive there.', team, second.needs, second.cases, ids[JUBAYER]);
  const release = await one(db, `INSERT INTO releases (project_id, name, due_on) VALUES ($1, '2.0', $2) RETURNING id`, [project, dayFromNow(2)]);
  await addRun(db, { project, release, name: 'Check before 2.0', environment: 'Chrome, Windows 11', closed: true, days: 2, by: ids[LEAD] }, caseIds.map((caseId) => ({ caseId, tester: ids[JUBAYER], done: ['passed'] })));
  const bug = await one(db, `INSERT INTO bugs (project_id, number, title, steps, expected, actual, area, severity, priority, status, release_id, reported_by, created_at, updated_at)
    VALUES ($1, 1, 'Stars are too bright on a small screen', '1. Open the app on a small screen', 'Stars are soft', 'Stars hide the text', '3D view', 'low', 'low', 'confirmed', $2, $3, $4, $4) RETURNING id`, [project, release, ids[JUBAYER], ago(3)]);
  await db.query(`INSERT INTO history (project_id, bug_id, user_id, action, created_at) VALUES ($1, $2, $3, 'bug.reported', $4)`, [project, bug, ids[JUBAYER], ago(3)]);
  await db.query('UPDATE projects SET next_bug = 2 WHERE id = $1', [project]);
}
