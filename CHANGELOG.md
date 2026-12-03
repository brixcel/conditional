# Changelog

All notable changes to the URSAC DSA Visualizer. The newest changes come first.

## [Unreleased] - 2026-12-03 (C12-C30 and G8-G18, Claude Code and Gemini)

Sources: `git log --oneline` and the Done rows in `TASK_BOARD.md`.

### Structures
- New pages and modules: Binary Search Tree (G8), Trie (G9), Graph with matrix, list and drawing views (G10),
  Disjoint Set Union (G11), Fenwick Tree (G12), Segment Tree (G13), Red-Black Tree with CLRS fix-ups and 20 case demos (C21).
  The site now has 17 structures.
- AVL Tree became a pure module with traced rotations (C12). Priority Queue is backed by a binary max-heap with
  first-in, first-out ties (C13). Hash table gained quadratic probing (C15).
- Stack, regular, circular and priority queue pages moved onto the step player with pseudocode (C20). Singly, doubly
  and circular linked lists got step players with pointer walks (C24) and a shared `src/core/list-renderer.js`.
- Stack Pop now always needs the typed top value (C20).

### Algorithms
- BFS, iterative and recursive DFS (C23), Dijkstra, Bellman-Ford and topological sort (C26), Kruskal and Prim (C27, C27b).
  The Graph page has a Traversal card and a Graph Algorithms card.
- Algorithm Techniques page: recursion, dynamic programming, greedy and backtracking, 11 demos (C25).
- Sorting accuracy fixes: quick sort worst case, heap sort best case, radix pseudocode, complexity wording (C22).

### Learning
- Lesson format and validator (C18), quiz engine and progress store (C19), and the Learn & Quiz page `learn.html`
  with topic index and saved progress (C28).
- Lessons and quiz banks for 19 topics: Stack and Sorting (C18, C19), queues, heap, hash table, searching (G14, G15),
  BST, AVL, Trie, Red-Black (G16), linked lists (G17), graph including its algorithms, DSU, Fenwick, Segment Tree (G18).
- "Lesson & quiz" link on all 20 visualizer pages (C29).

### Accessibility
- Sorting and searching bar states use patterns and a check mark, not colour alone (C14).
- Player keys ignore focusable scroll boxes and the open nav drawer (C16), and every player page uses `bindPlayerKeys` (C17).
- Audit of 22 pages in light and dark, at 375px, with reduced motion (C30): discarded-bar text contrast,
  `--control-border` 3:1 for inputs, selects and secondary buttons, `DSA_UI.markInvalid` on seven pages, 44px touch targets.

### Tooling and tests
- Real-code tests for every module (seeded property tests against references or brute force), page-static tests
  (`hash-table-page-static`, `player-keys-static`, `a11y-static`, `a11y-c30`, `lesson-links`), and verification tests
  for lessons and quiz banks (`lessons`, `quiz-banks-g15` to `g18`, `learn`, `quiz`).
- `npm test` at C31: 1075 node:test tests pass, plus 97 legacy assertions.
- Review fixes applied by Claude at merge for G14-G18: registry-exact pseudocode for AVL and Red-Black, per-block module key.
- Specialist agents: QA, review and routine agents run on Sonnet; correctness-critical ones stay on Opus.

## [Unreleased] - 2026-11-25 (Claude Code, while Gemini works on G1–G4)

### Changed (2026-11-26, Claude: C12)
- AVL Tree moved to a module page. Logic lives in `src/structures/avl.js` (real nodes with
  stable ids and stored heights, capacity 1-31, unique integer keys, errors returned as values).
  The page (`src/pages/avl-page.js`) replays the recorded steps with the shared StepPlayer:
  the walk down, the new leaf, each height/balance update on the way back up, the tree in its
  unbalanced state with the case named (LL, RR, LR, RL), then each rotation, with nodes gliding
  to their new positions by id. Every node shows its height and balance factor.
- New: rotation-case demos (all four cases, on insert and on delete), node-role highlight
  (root, leaves, internal), search, min/max and build-from-list.
- Removed: `avl-tree.js`, the canvas view, and the "Balance Tree" and disabled "Update Node"
  controls (an AVL tree is always balanced; update is delete + insert).
- `tests/avl.test.js` replaces `tests/avl-real.test.js`: 300 seeded sequences checked against a
  sorted-set model after every operation, plus hand-checked shapes for every rotation case.

### Added (2026-11-25 22:22, Claude: C5)
- Counting Sort and Radix Sort (LSD, base 10) on the Sorting page. Both make
  0 comparisons, write values through a stable right-to-left placement, and show the
  count, prefix-sum and placement phases step by step. Radix Sort shifts negative
  keys to non-negative digits and says so. Tests check stability using the recorded
  source index of every placement, plus write counts and the number of digit passes.

### Changed (2026-11-25 22:00, Claude: C3)
- AVL Tree: insert and delete now animate. When a rotation is needed, the page first
  shows the tree right after the plain BST insert/delete, with the unbalanced node (BF ±2)
  ringed in red and named in the output. Then every node slides to its post-rotation position,
  tracked by a stable node id so students can follow it.
  The intermediate tree comes from replaying a plain BST insert/delete on a snapshot. Tests
  confirm that over 4,000 random operations it matches the real AVL code's state before rebalancing.
- AVL Tree: rotations caused by **deletes** are now explained (LL/LR/RR/RL), including
  cascades ("… Then: …"). Before, deletes never said a rotation happened.
- Animations respect reduced-motion and do not freeze in background tabs.
- AVL output text is set with `textContent` instead of `innerHTML`.

### Changed (2026-11-25 21:53, Claude: C2c)
- Circular Queue and Priority Queue pages now run on the tested modules
  (`src/pages/circular-queue-page.js`, `src/pages/priority-queue-page.js`). Their
  inline `<script>` copies of the logic are gone, and buttons use ids instead of `onclick`.
- Circular Queue: messages show the modulo step (e.g. "rear = (5 + 1) mod 6 = 0, wrapped").
  Fixed overlapping Front/Rear labels when both point at one slot. The status
  banner is now announced to screen readers.
- Priority Queue: max size is now 1–50 (it had no limit), and messages explain where an item
  was placed and how many it jumped ahead of.

### Changed (2026-11-25 21:50, Claude: C2b)
- Stack page now runs on the tested `Stack` module (`src/pages/stack-page.js`).
  The old `stack.js` kept the stack inside the DOM and read values back from bar text.
  Messages now name the top index, and a capacity above 12 is rejected instead of silently cut to 12.
- Overflow messages say "the only slot is used" for capacity 1.

### Changed (G1 by Gemini, reviewed and merged by Claude)
- AVL Tree, Stack and Singly Linked List no longer use `alert()`/`prompt()`
  (24 calls → 0). Inputs are labelled, errors appear inline, and focus moves to
  the field that needs fixing. AVL Update has its own target/new-value fields,
  and Singly LL gained Index and New Address fields.
- Singly Linked List: fixed a crash on load (missing `#operationIndex`).

### Fixed
- Singly Linked List: Replace Address accepted any text and drew it with
  `innerHTML`, so typed HTML was rendered. Addresses must now be 1–12 letters,
  digits, `-` or `_`.

### Added
- `src/structures/stack.js` and `src/structures/queue.js` (LinearQueue,
  CircularQueue, PriorityQueue): pure modules returning `{ ok, value | error, steps }`,
  with null (not −1) for empty peeks.
- `src/core/validate.js` `parseInteger()`: shared whole-number parsing with readable errors.
- `tests/structures.test.js`: each structure checked against a reference model
  over thousands of seeded random operations, plus edge cases.
- Regular Queue page now uses `LinearQueue`. It shows every array slot, the
  front/rear indices, freed slots, and a live state line.

### Changed
- **Regular Queue behaviour:** the old page blocked every enqueue after any
  dequeue until "Clear". It now behaves like a real linear array queue:
  enqueue works until `rear` reaches the last index, and then the page explains
  the "false overflow" (free slots before `front` cannot be reused) and links
  to the circular queue. The dequeue-by-typing-the-front-value rule is unchanged.
- Regular Queue messages stay visible next to the stage instead of auto-hiding
  after 5 seconds at the top of the page.

### Removed
- `regularqueue.js` (replaced by `src/pages/regular-queue-page.js`).

### Added (earlier in this session)
- Merge Sort, Quick Sort (Lomuto, last-element pivot) and Heap Sort on the
  Sorting page. Recursive sorts fade bars outside the active subarray and show
  recursion depth, active range and the current pivot.
- Steps can carry `range`, `depth` and `key` context (see `Tracer.ctx`).
- Tests: quick-sort partition correctness, heap property after build,
  merge-sort comparisons ≤ n·⌈log2 n⌉, quick-sort O(n²) on sorted input.

### Fixed
- Accessibility: the closed sidebar's links were still reachable with Tab
  (about 10 invisible stops before page content). The sidebar is now `inert`
  while closed. The toggle has `aria-expanded`/`aria-controls`. Opening moves
  focus into the sidebar, Tab is trapped while open, and Esc or close returns
  focus to the toggle. The current page link has `aria-current="page"` and the
  page container is exposed as the main landmark.

## [Earlier] - 2026-11-25 (foundation pass, Claude Code)

### Added
- **Sorting Algorithms page** (`sorting.html`): Bubble, Selection and Insertion
  Sort with play/pause, step forward/back, reset, speed (0.5x–4x), a scrubber,
  keyboard shortcuts (Space, ←/→, Home), live pseudocode line highlighting,
  plain-language step messages, comparison/write counters, custom or random
  input with inline validation, and a complexity comparison table.
- `src/core/step-player.js`: reusable, DOM-free playback engine for recorded algorithm steps.
- `src/algorithms/sorting.js`: sorts that record real execution snapshots (nothing is scripted).
- Real-code tests with Node's built-in runner (`npm test`):
  - `tests/sorting.test.js`: correctness over 600 seeded random arrays,
    textbook comparison counts, input validation, no early "final" marking.
  - `tests/step-player.test.js`: playback bounds, timing, pause and replay.
  - `tests/avl-real.test.js`: loads the actual `avl-tree.js` and verifies AVL
    invariants (order, |BF| ≤ 1, heights, parent links) over 150 random insert/delete runs.
- Sidebar "Algorithms" category and homepage card for the sorting page.
- `.state-monitor` styling. The class was used on the Stack page but had no CSS.
- Nine Claude Code agents in `.claude/agents/`.
- Project docs: `PROJECT_CONTEXT.md`, `IMPLEMENTATION_ROADMAP.md`,
  `TASK_BOARD.md`, `GEMINI_HANDOFF.md`, `CLAUDE_HANDOFF.md`, this changelog.
- `package.json` (`npm test`, `npm run dev`) with no dependencies.

### Changed
- `test_regression.js` moved to `tests/legacy-regression.cjs`. Its header now
  states that suites 1-8 test copies, and it exits non-zero on failure.
- `plan.md` and the September audit moved to `docs/archive/`.

### Removed
- `.playwright-mcp/` debug screenshots from version control (now in `.gitignore`).
