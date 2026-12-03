// Unit tests for the pure Algorithm Techniques view helpers (C25).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    toGeneralTree,
    callCountsByArg,
    repeatOrdinals,
    tracebackCells,
    attackLine,
    hanoiDiscLayout,
    HANOI_GEOMETRY,
    timeToX,
} from "../src/core/technique-views.js";
import { layoutGeneralTree } from "../src/core/tree-layout.js";
import { fibonacciNaive, factorial, towerOfHanoi, HANOI_PEGS } from "../src/algorithms/recursion.js";
import { knapsack01, lcs } from "../src/algorithms/dynamic-programming.js";
import { nQueens, subsetSum } from "../src/algorithms/backtracking.js";

test("toGeneralTree: children in call order, root found, empty input", () => {
    const flat = [
        { id: 0, parentId: null },
        { id: 1, parentId: 0 },
        { id: 2, parentId: 1 },
        { id: 3, parentId: 0 },
    ];
    const t = toGeneralTree(flat);
    assert.equal(t.rootId, 0);
    assert.deepEqual(t.nodes.find((n) => n.id === 0).children, [1, 3]);
    assert.deepEqual(t.nodes.find((n) => n.id === 1).children, [2]);
    assert.deepEqual(toGeneralTree([]), { nodes: [], rootId: null });
});

test("naive fib call tree lays out with one slot per leaf and no overlaps", () => {
    const res = fibonacciNaive(6);
    const tree = res.steps.at(-1).tree;
    const layout = layoutGeneralTree(toGeneralTree(tree), { levelGap: 66, minGap: 46 });
    assert.equal(layout.nodes.length, tree.length);
    assert.equal(layout.edges.length, tree.length - 1);
    const leaves = tree.filter((n) => !tree.some((c) => c.parentId === n.id)).length;
    assert.equal(layout.width, leaves * 46);
    const byDepth = new Map();
    for (const n of layout.nodes) {
        const xs = byDepth.get(n.depth) || [];
        xs.push(n.x);
        byDepth.set(n.depth, xs);
    }
    for (const xs of byDepth.values()) {
        xs.sort((a, b) => a - b);
        for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= 46 - 1e-9);
    }
});

test("callCountsByArg and repeatOrdinals match the recorded naive-fib call counts", () => {
    const res = fibonacciNaive(6);
    const last = res.steps.at(-1);
    const counts = callCountsByArg(last.tree);
    assert.deepEqual(counts.map((c) => c.arg), [6, 5, 4, 3, 2, 1, 0]);
    for (const { arg, count } of counts) assert.equal(count, last.callCounts[arg]);
    const ord = repeatOrdinals(last.tree);
    const maxPerArg = new Map();
    for (const n of last.tree) maxPerArg.set(n.arg, Math.max(maxPerArg.get(n.arg) || 0, ord.get(n.id)));
    for (const [arg, k] of maxPerArg) assert.equal(k, last.callCounts[arg]);
    // Factorial never repeats an argument.
    const f = factorial(5).steps.at(-1).tree;
    assert.ok([...repeatOrdinals(f).values()].every((k) => k === 1));
});

test("tracebackCells: knapsack take/skip marks follow the recorded traceback", () => {
    const res = knapsack01([1, 3, 4, 5], [1, 4, 5, 7], 7);
    const cells = tracebackCells(res.steps, res.steps.length - 1);
    const tb = res.steps.filter((s) => s.type === "traceback");
    assert.equal(cells.length, tb.length);
    cells.forEach((c, i) => {
        assert.deepEqual([c.row, c.col], tb[i].cell);
        assert.equal(c.mark, tb[i].decision);
    });
    const taken = cells.filter((c) => c.mark === "take").map((c) => c.row - 1).sort();
    assert.deepEqual(taken, res.value.items);
    // Before the traceback starts there is no path.
    const firstTb = res.steps.findIndex((s) => s.type === "traceback");
    assert.deepEqual(tracebackCells(res.steps, firstTb - 1), []);
});

test("tracebackCells: LCS path matches step.path and marks matches", () => {
    const res = lcs("abcbdab", "bdcaba");
    const last = res.steps.at(-1);
    const cells = tracebackCells(res.steps, res.steps.length - 1);
    assert.deepEqual(cells.map((c) => [c.row, c.col]), last.path);
    assert.equal(cells.filter((c) => c.mark === "match").length, res.value.length);
});

test("attackLine: squares strictly between attacker and target", () => {
    assert.deepEqual(attackLine({ row: 0, col: 1, kind: "column" }, { row: 3, col: 1 }), [
        { row: 1, col: 1 }, { row: 2, col: 1 },
    ]);
    assert.deepEqual(attackLine({ row: 0, col: 0, kind: "diagonal" }, { row: 3, col: 3 }), [
        { row: 1, col: 1 }, { row: 2, col: 2 },
    ]);
    assert.deepEqual(attackLine({ row: 0, col: 3, kind: "diagonal" }, { row: 2, col: 1 }), [{ row: 1, col: 2 }]);
    assert.deepEqual(attackLine({ row: 1, col: 1, kind: "column" }, { row: 2, col: 1 }), []);
    assert.deepEqual(attackLine(null, { row: 2, col: 1 }), []);
    assert.deepEqual(attackLine({ row: 0, col: 0, kind: "diagonal" }, { row: 2, col: 1 }), []);
});

test("attackLine: every recorded N-Queens conflict gives a line of empty squares", () => {
    for (const n of [4, 5, 6]) {
        for (const s of nQueens(n).steps.filter((x) => x.type === "conflict")) {
            for (const sq of attackLine(s.attacker, s.cell)) {
                assert.ok(sq.row > s.attacker.row && sq.row < s.cell.row);
                assert.notEqual(s.queens[sq.row], sq.col, "a queen sits on the attack line");
            }
        }
    }
});

test("hanoiDiscLayout: discs stack bottom up and stay centred on their peg", () => {
    const g = HANOI_GEOMETRY;
    const res = towerOfHanoi(3);
    for (const s of res.steps) {
        const discs = hanoiDiscLayout(s.pegs, HANOI_PEGS);
        assert.equal(discs.length, 3);
        assert.deepEqual(discs.map((d) => d.disc), [1, 2, 3]);
        for (const d of discs) {
            const p = HANOI_PEGS.indexOf(d.peg);
            assert.equal(d.cx, g.padX + g.pegGap / 2 + p * g.pegGap);
            assert.equal(d.y, g.baseY - (d.level + 1) * g.discHeight);
            assert.equal(d.x + d.width / 2, d.cx);
            assert.ok(d.width < g.pegGap);
        }
        for (const peg of HANOI_PEGS) {
            const on = discs.filter((d) => d.peg === peg).sort((a, b) => a.level - b.level);
            for (let i = 1; i < on.length; i++) assert.ok(on[i].width < on[i - 1].width, "larger disc on a smaller one");
        }
    }
});

test("timeToX: linear, clamped, safe for zero range", () => {
    assert.equal(timeToX(0, 10, 100, 400), 100);
    assert.equal(timeToX(10, 10, 100, 400), 500);
    assert.equal(timeToX(5, 10, 100, 400), 300);
    assert.equal(timeToX(20, 10, 100, 400), 500);
    assert.equal(timeToX(-3, 10, 100, 400), 100);
    assert.equal(timeToX(3, 0, 100, 400), 100);
});

test("subset-sum tree converts to a layout with one node per recorded node", () => {
    const res = subsetSum([3, 34, 4, 12, 5, 2], 9);
    const tree = res.steps.at(-1).tree;
    const layout = layoutGeneralTree(toGeneralTree(tree), { levelGap: 64, minGap: 44 });
    assert.equal(layout.nodes.length, tree.length);
    for (const n of tree) {
        if (n.parentId === null) continue;
        assert.ok(layout.edges.some((e) => e.from === n.parentId && e.to === n.id));
    }
});
