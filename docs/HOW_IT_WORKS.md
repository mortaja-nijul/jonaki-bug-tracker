# How it works, in simple words

Read this next to the code. You should be able to explain each part without looking.

## The path of one request

`app.ts` receives it → `loadUser` finds who is logged in → `allow('...')` checks the role → the route checks the input → a service does the work → the database saves it.

## Six ideas to understand

1. **A list of steps.** `steps` in `services/bugs.ts` holds every step a bug can take: from where, to where, and who may do it. This is called a state machine. The buttons on the page come from the same list, so the page and the server always agree.
2. **Two people, one rule.** The developer who fixed a bug cannot say that it works. The bug remembers `fixed_by`, so changing your role does not help.
3. **Locking.** Two people move the same bug at the same moment. `FOR UPDATE` makes the second one wait for the first.
4. **Version number.** You open a bug and go for tea. A teammate changes it. Your page still sends the old version number, so the server refuses and nothing is overwritten. This is called optimistic locking.
5. **All or nothing.** When a failed test becomes a bug, the result and the bug are saved in one transaction. If the bug cannot be saved, the result is not saved either.
6. **History that cannot change.** A trigger in the database refuses every update and delete on the `history` table, even when someone writes the SQL by hand. Only the owner of the database could remove the trigger itself.

Why both 3 and 4? The lock protects one short moment. The version number protects the minutes while a page is open.

## How the release check works

`releaseCheck()` in `services/release.ts` asks five questions:

1. Does every requirement have a test?
2. Did we run every test for this release?
3. Do enough tests pass? 95% unless the manager chose another number.
4. Is it free of critical and high bugs?
5. Did somebody check every fix?

The pass rate is always rounded down, so 94.9% is never shown as 95%. A bug with no release counts too, because it could be in any release. The manager can still release with a red check, but must write why, and the reason stays in the history.

## How the other parts work

- **Duplicate warning.** `likeness()` in `similar.ts` takes the important words of two titles, cuts endings such as "ing" and "ed", and counts how many are the same. From 0.4 the old bug is shown. One shared word is never enough.
- **Test runs.** A run copies the steps of each test. If someone changes the test later, the old result still shows what was really tested.
- **Automated results.** `readResults()` reads the JUnit file piece by piece. A file with `DOCTYPE` or `ENTITY` is refused, because such files can be used to read secret files or to fill the memory (XXE). If one test case has two results, one failure means failed.
- **Project key.** Only the hash of the key is saved. If someone steals the database, they still do not have the key.
- **Client.** A client sees only bugs they reported, and only comments marked for them. This is part of the query, not hidden on the page.
- **CSV file.** A title such as `=HYPERLINK(...)` would run as a formula in Excel. `csvCell()` puts a quote mark first, so it stays text.

**A problem worth telling in an interview.** The PDF report worked on the server, but not in the live demo. The code used `Buffer`, which Node.js has and a browser does not. The server tests were green, because they only run in Node.js. Clicking through the demo as every role found it. What it teaches: test in the same place where people will use it.

## Interview questions

**What is the difference between severity and priority?** Severity is how bad the bug is. Priority is how soon we fix it. A wrong company name on the first page is low severity but high priority. In Jonaki the tester sets the severity, and a lead can change the priority.

**What makes a good bug report?** Steps to repeat it, what should happen, what really happened, and where it happened. The report page asks for all of them.

**What is the difference between retesting and regression testing?** Retesting checks that the one bug is gone. Regression testing checks that the fix did not break something else. "To check" is retesting. A new test run is regression testing.

**What is the difference between a test case and a test run?** A test case says what to do. A test run is one time that we do it, for one release, with results.

**How do roles work?** `permissions.ts` lists which roles have each permission. Every route asks for one. A role that is not listed gets 403.

**How do you stop someone from seeing another project?** The query joins the project's members. For someone who is not a member, the bug returns 404, as if it did not exist.

**Why 404 and not 403 there?** 403 would tell them that the bug exists.

**What happens when two people move the same bug?** One wins. The other waits, then sees that the version changed and gets a clear message. A test sends both at the same moment.

**Why PostgreSQL?** Bugs, tests, runs and requirements are connected to each other. Coverage is one question over several tables, and the database keeps the connections correct.

**How do you know the tests are useful?** I broke the code on purpose in six places, one at a time: no lock, no version check, no check of the own fix, no membership check, a wrong permission, and rounding up. Each time the matching test failed.

**100% of the tests pass. Is the software free of bugs?** No. Tests show that bugs exist. They cannot show that none are left. That is why the release check asks more than the pass rate.

**Is the live site the real server?** It is the same backend code running inside the visitor's browser, so each visitor has a private copy. The real server with PostgreSQL runs with `npm start`, and it is what the tests use.

**How is it different from Jira?** Jira is much bigger and can be changed in many ways. Jonaki keeps bugs, tests, coverage and the release decision in one small tool with fixed rules.

**What would you improve?** Email alerts, a board that updates by itself, file storage for the screenshots, and a duplicate warning that understands meaning.

## Try it yourself

1. Change `similarFrom` in `config.ts` to `0.9` and see which test fails.
2. Remove `FOR UPDATE OF b` in `services/bugs.ts`, run the tests, then put it back.
3. Add a new step to the `steps` list and see where the button appears.
