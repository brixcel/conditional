# Gemini Handoff

Work packets for Gemini in Antigravity. Claude Code writes them, Gemini
implements them, and Claude reviews them before merge.

## Status (all times Philippine time, UTC+8)

Times from 22:20 on come from an internet clock (`sh scripts/now-pht.sh`). Earlier
times came from this PC's clock, which was about 8 minutes slow.

| | |
|---|---|
| Last updated by Claude | 2026-12-03 13:58 PHT |
| Claude reviews Gemini branches | **paused since 02:26** (automatic review turned off to save usage). Ask Claude for a review when a branch is ready |
| Merged | G1, G2, G3 (2026-11-25); G4-G10 (2026-11-26); **G11, G12, G13 merged to `main` at 2026-11-27 02:23** |
| **Gemini: do next** | **G19** (Algorithm Techniques lesson + quiz, branch `gemini/g19-techniques-learning` from fresh `main`). G17 and G18 are merged; read their review notes in CLAUDE_HANDOFF.md. Take only the task named here |
| Claude is working on | Reviewing G11-G13; BFS/DFS on the graph page (C23), linked-list pages on the step player (C24), recursion/DP/greedy/backtracking demos (C25). Don't edit the linked-list pages or `graph.html` |

**Short prompt for Antigravity after the first time:**
> Continue: read the Status table in `GEMINI_HANDOFF.md`, do the task under
> "Gemini: do next" following the rules below, then file your report in
> `CLAUDE_HANDOFF.md` with the time you finished.

## How to start (paste this into Antigravity)

> You are working on the URSAC DSA Visualizer repo. Read `PROJECT_CONTEXT.md`
> and `GEMINI_HANDOFF.md` first. Take task **G_** only.
> 1. `git checkout main && git pull`, then `git checkout -b gemini/<task-id>-<short-name>`.
>    Always start from fresh `main`, even if your previous branch is still checked out.
> 2. Edit only the files listed under "Files you own" for that task. If you
>    need to change any other file, stop and write the request in your report instead.
> 3. Follow the conventions in `PROJECT_CONTEXT.md`. Do not add dependencies,
>    CDN scripts, a build step, React, or Tailwind.
> 4. Run `npm test` before you finish. It must pass. Paste the real summary lines.
> 5. Check the pages you changed in a browser at 375px and desktop width
>    (`npm run dev` → http://localhost:5501) and confirm there are no console errors.
> 6. Stage only the files your task owns (`git add <files>`, never `git add -A`),
>    commit to your branch and push it. Do not merge into `main`.
> 7. Append your report to `CLAUDE_HANDOFF.md` using its template (include the
>    time you finished, Philippine time), set the task to Review in `TASK_BOARD.md`,
>    and push. Claude's next automatic check picks it up.
> Never claim a check you did not run. If something is unclear, write the
> question in your report rather than guessing.

## Model routing (save tokens)
Run the main Antigravity agent on **Gemini Neon**. It plans, owns the branch, writes
the hard logic (`src/structures/`, `src/algorithms/`) and the final report. Hand
everything else to a cheaper subagent, using the `.claude/agents/` role files:

| Work | Model | Agent roles |
|---|---|---|
| Plan, hard module logic, tricky bugs, final review of your own diff | Neon (main) | `data-structures`, `algorithms` |
| Page controllers, renderers, tests, a11y/QA audits, lesson and quiz drafts | Hydrogen or Argon | `visualization-engineer`, `qa-engineer`, `accessibility-performance`, `ui-ux-designer`, `learning-content`, `quiz-challenges` |
| Running `npm test`, grep counts, CSS class lists, board/handoff edits | Flash | `chores` |

Ignore the `model:` line in the role files; it is for Claude Code. Give a subagent
the exact files and acceptance criteria, not the whole repo. If a cheaper model's
work fails `npm test` twice, move that piece up one tier.

## Rules for every task
- **Spend tokens carefully.** Read only the Status table, these rules and your own task's
  section. Do not open `docs/archive/` or old reports unless the task says to. To find a
  section, search for its heading instead of reading whole files. Keep your report to
  the template; paste test summary lines, not full logs.
- **One task per branch.** Never edit a file another open task owns (see `TASK_BOARD.md`).
- **Never edit** `shared.js`, `index.html`, `package.json`, `src/core/*` or
  `.claude/*` unless your task says so. Claude integrates nav and core changes.
- **Do not change behaviour you were not asked to change.** Keep every existing
  operation working, including its current validation rules.
- **No fake functionality.** Every button must do what its label says.
- **Messages:** use the page's existing message area or an
  `.alert-banner.alert-live` element with `role="alert"` (errors) or
  `aria-live="polite"` (info). Never use `alert()`/`prompt()`/`confirm()`.

---

Done specs G1-G18: `docs/archive/gemini-specs-2026-11.md`. Do not read them unless a task says to.

## G19: Lesson + quiz bank for Algorithm Techniques <a id="g19"></a>
**Status: ready after you report G18.** Start from fresh `main` on branch `gemini/g19-techniques-learning`.
**Files you own:** new `content/lessons/techniques.json`, `content/quizzes/techniques.json`, and a NEW test file
`tests/quiz-banks-g19.test.js`.
**Do not edit:** existing files.
**Do:** as G14 and G15 for `techniques.html` (topic id `techniques`). The page has one demo picker (`#demoSelect`) with
11 demos across four techniques: recursion (factorial, naive Fibonacci, Tower of Hanoi), dynamic programming (memoized
and bottom-up Fibonacci, 0/1 knapsack, LCS), greedy (coin change, activity selection) and backtracking (N-Queens, subset
sum). Modules: `src/algorithms/recursion.js`, `dynamic-programming.js`, `greedy.js`, `backtracking.js`; registries
`RECURSION_INFO`, `DP_INFO`, `GREEDY_INFO`, `BACKTRACKING_INFO`. Quote the visible button names exactly ("Run",
"Default input", "⏮ Reset", "◀ Back", "▶ Play", "Step ▶"). The lesson must teach when greedy fails (coins 1, 3, 4 and
amount 6: the page shows "✗ Greedy is not optimal for this input.") and why memoization turns naive Fibonacci's
exponential call tree into O(n). Quiz questions must include: number of Hanoi moves for n discs, a knapsack best value,
an LCS length, a greedy coin count, the first N-Queens solution for n = 4, and number of calls of naive fib(n); recompute
every answer in the test with the real modules.
**Pseudocode note for G19 (new):** a pseudocode block may now carry `"module": "src/algorithms/<file>.js"` next to `"registry"`, so one lesson can copy from several modules (recursion.js, dynamic-programming.js, greedy.js, backtracking.js). Use it; every block must be an exact registry copy. Registry blocks are exempt from the 12-line, 80-character and indentation limits.
**Done when:** `npm test` passes; your lesson renders on `learn.html?topic=techniques`; your report lists each tryIt
you clicked through.

---
## Queue after these (not ready yet)
Claude will add the next tasks here after G19 (likely accessibility fixes from an audit, and Floyd-Warshall content).
