# Real problems and how this project handles them

Rows with a number come from published studies or an official report. The others are common risks. This project shows one way to reduce each problem.

| Problem | What this project does | Where |
|---|---|---|
| Reports miss what developers need most: clear steps to repeat the bug [1] | The report page asks for the steps, what should happen, what happened and where | `pages/NewBug.tsx` |
| A "fixed" bug comes back. In four Eclipse projects this happened to about 6 to 10% of bugs, and they took 1.6 to 2.1 times longer to settle [2] | Another person checks every fix, and each bug counts how often it came back | `services/bugs.ts` |
| The same bug is reported again in other words [3] | Similar bugs are shown while the title is typed. A duplicate points to the first bug, so nothing in it is lost | `services/similar.ts` |
| Software goes out without a second look. In 2012 Knight Capital lost more than 460 million dollars in about 45 minutes after new code was not put on all its servers. Nobody else had checked it [4] [5] | Five checks before a release. Going on with a red one needs a written reason | `services/release.ts` |
| A requirement is forgotten and never tested | The coverage table shows every requirement without a test | `services/release.ts` |
| A bug stays open and nobody touches it | After 7 days it is on the project manager's home page | `routes/projects.ts` |
| Two people change the same bug and one change is lost | A lock and a version number. The second person is told | `services/bugs.ts` |
| Someone changes the history to hide a mistake | The database refuses it | `migrations/001_init.sql` |
| A client reads the team's private talk | Clients get only their own reports and comments marked for them | `routes/bugs.ts` |
| Automated results stay in a file that nobody opens | The results come into the same tables as the manual ones | `services/result-file.ts` |

## What the studies also say

- In study [1] duplicates did not bother developers much, because a second report can add useful details. So Jonaki warns about a duplicate but does not block it.
- Study [3] is about duplicates that share few words. A word comparison, like the one here, misses many of those.
- Studies [1] and [2] look at open source projects. A small company can be different.

## Sources

1. Zimmermann and others, "What Makes a Good Bug Report?", IEEE Transactions on Software Engineering, 2010: https://thomas-zimmermann.com/publications/files/zimmermann-tse-2010.pdf
2. "Revisiting reopened bugs in open source software systems", 2022, which gives the numbers of Mi and Keung (2016): https://arxiv.org/abs/2202.08701
3. A study of duplicate bug reports and the special words in them, 2025: https://arxiv.org/abs/2503.18832
4. U.S. Securities and Exchange Commission, 2013: https://www.sec.gov/news/press-release/2013-222
5. A summary of the SEC order, with paragraph numbers: https://www.jrvarma.in/blog/Y2013/Knight-Capital.html
