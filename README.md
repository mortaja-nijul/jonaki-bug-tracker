<div align="center">

# Jonaki

**জোনাকি · Every open bug is a light. Put them out.**

A bug tracking and test management system for a software team. Six roles take a bug from "found" to "really fixed", and a release check says if the software is ready for its users. Every person and bug in it is made up.

<a href="https://jonaki-code.vercel.app"><img src="https://img.shields.io/badge/Live%20site-Vercel-4D5A0F?style=for-the-badge&logo=vercel&logoColor=white" alt="Live site"></a>
<a href="https://nijul.vercel.app"><img src="https://img.shields.io/badge/Portfolio-1D2710?style=for-the-badge&logo=vercel&logoColor=white" alt="Portfolio"></a>

<img src="https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19">
<img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/Tailwind%20CSS-4-0E7490?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4">
<img src="https://img.shields.io/badge/Node.js-Express%205-2F6B2F?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js and Express 5">
<img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL 16">
<img src="https://img.shields.io/badge/Vitest-56%20tests-4D7C0F?style=for-the-badge&logo=vitest&logoColor=white" alt="Vitest">

[![Tests](https://github.com/mortaja-nijul/jonaki-bug-tracker/actions/workflows/tests.yml/badge.svg)](https://github.com/mortaja-nijul/jonaki-bug-tracker/actions/workflows/tests.yml)

</div>

---

<p align="center"><img src="docs/pictures/home.png" width="100%" alt="QA lead's home page: ten open bugs shown as fireflies, and the work that is waiting"></p>

| The bug board | Release check |
|---|---|
| ![Board with five columns from New to Done](docs/pictures/board.png) | ![Five questions that must be green before a release](docs/pictures/release.png) |

<p align="center">
  <img src="docs/pictures/bangla.png" width="70%" alt="Coverage table with the menus in Bangla">
  <img src="docs/pictures/phone.png" width="20%" alt="Tester's home page on a phone">
</p>

## Try it

Open the [live site](https://jonaki-code.vercel.app) and press one of the people. No account is needed. You get your own private copy, and refreshing the page starts it again.

A good first tour:

1. **Tania** (tester): report a bug. If it looks like an old one, you get a warning.
2. **Nabila** (QA lead): confirm the bug and give it to a developer.
3. **Fahim** (developer): fix it and send it back. Then look for a button to close it. There is none.
4. **Sharmin** (project manager): open the release check and see why 1.1 is not ready.
5. **Kamal** (client): see only his own reports and a simple summary.

## Features

| | |
|---|---|
| **Bug board** | Five columns. A card moves only to a step that your role may take |
| **Good reports** | Steps, what should happen and what happened are asked for. Up to six screenshots, with marks drawn on them |
| **Duplicate warning** | Shows similar bugs while you type the title, in English and in Bangla |
| **Test cases and runs** | A tester writes, a lead approves, and a run shares the tests between testers |
| **Failed test becomes a bug** | One click, and everything about the test is copied |
| **Coverage** | Which requirement has a test, and did it pass |
| **Release check** | Five questions. A red one can be skipped only with a written reason that stays |
| **Automated results** | Takes the JUnit file that Playwright, Vitest, pytest and others can write |
| **Reports** | Charts, a PDF and a CSV file |
| **Look** | English and Bangla, computer, tablet and phone |

## Roles

| Role | Can do | Cannot do |
|---|---|---|
| Admin | Manage people and projects, read the history | See bugs or tests |
| Project manager | Sort bugs, decide not to fix, release the software | Say that a fix works |
| QA lead | Sort bugs, approve test cases, start test runs, check fixes | Release the software |
| Tester | Report bugs, write and run tests, check fixes | Approve a test case |
| Developer | Fix bugs and send them to be checked | Close their own fix |
| Client | Report bugs, follow them and see the progress | See the team's board or inside talk |

The rules are in one file: [`server/permissions.ts`](server/permissions.ts).

## The life of a bug

```
New  →  Confirmed  →  Fixing  →  To check  →  Done
              ↑           ↑____________|         |
              |        still broken              |
              |__________________________________|
                         it came back
```

1. The server reads the bug and locks its row.
2. It checks that nobody changed the bug after you opened it.
3. It looks for the step in one list: from where, to where, and which role. A step that is not in the list is refused.
4. Nobody can check their own fix, even if their role changed in between.
5. The move, the history line and the alerts are saved together, or not at all.

The history can only grow. A database trigger refuses every change to it.

## Send automated test results

Put the number of the test case in the test name, such as `BANK-T12`, and send the file with the project's key. The admin makes the key.

```bash
curl -X POST http://localhost:4000/api/robot/results \
  -H "Authorization: Bearer $JONAKI_KEY" \
  -H "Content-Type: application/json" \
  -d "$(jq -n --rawfile xml results.xml '{xml: $xml, name: "Nightly tests", environment: "Chrome", release: "1.1"}')"
```

This needs your own server. The live demo has no address to send to, but the QA lead can choose a file there.

## Tech stack

| Layer | Used |
|---|---|
| Front end | React 19, TypeScript, Tailwind CSS 4, Vite, React Router |
| Back end | Node.js, Express 5, Zod for input checks |
| Database | PostgreSQL 16 with plain SQL, locks and a trigger |
| Login | Sessions and bcrypt, with a wait after five wrong tries |
| Tests | Vitest and Supertest, run by GitHub Actions on every push |
| Hosting | Vercel |

## Project structure

```
.
├── server/
│   ├── app.ts              # connects everything
│   ├── permissions.ts      # which role may do what
│   ├── routes/             # one file for each area
│   ├── services/           # the rules: bugs, tests, release check, reports...
│   └── migrations/         # database tables
├── client/
│   ├── src/pages/          # one page for each kind of work
│   ├── src/bangla.ts       # every Bangla text
│   └── preview/            # runs the real backend code inside the browser
├── tests/                  # 56 tests
└── docs/                   # how it works, real problems, pictures
```

## Run locally

Needs Node.js 22 and Docker (or your own PostgreSQL 16).

```bash
docker compose up -d
npm install
cp .env.example .env
npm run db:seed
npm run dev        # the server, keep it running
npm run dev:web    # the web pages, in a second terminal
```

Open http://localhost:5173 and press one of the demo people.

## The live demo

The live demo has no server. `npm run build:preview` puts the backend code and a real PostgreSQL ([PGlite](https://pglite.dev)) inside the page, with small stand-ins for Express and the login session. Every visitor gets a private copy, so people do not see each other's changes. To share one Jonaki with a team, run the real server.

## Tests

```bash
docker compose exec db createdb -U jonaki jonaki_test
npm test
```

56 tests cover every role against every permission, every step a bug can and cannot take, two people moving the same bug at the same moment, unsafe files, the release check, and a Bangla version for every sentence.

My robot tester, [Nikhut](https://github.com/mortaja-nijul/nikhut-robot-tester), also uses the live site and a real server every night.

## Read more

- [Real problems and how this project handles them](docs/REAL_PROBLEMS.md)
- [How it works, in simple words](docs/HOW_IT_WORKS.md)

## Known limits

Alerts stay inside the app; there is no email. Alerts arrive by themselves within 20 seconds, but an open board shows a teammate's change only after you open it again. The duplicate warning compares words, so it misses a bug that is described in completely different words. Screenshots are kept in the database, which is fine for a small team but not for a very large one.

## Author

**Khandokar Mortaja Nijul**, Computer Science and Engineering, Daffodil International University

[Portfolio](https://nijul.vercel.app) · [GitHub](https://github.com/mortaja-nijul) · [LinkedIn](https://www.linkedin.com/in/mortaja-nijul-9a5a9b1ba)

## License

[MIT](LICENSE) © 2026 Khandokar Mortaja Nijul

The fonts and libraries keep their own licences, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
