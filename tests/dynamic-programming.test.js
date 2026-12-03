import { test } from "node:test";
import assert from "node:assert/strict";
import {
    DP_INFO,
    fibonacciMemo,
    fibonacciTable,
    knapsack01,
    lcs,
} from "../src/algorithms/dynamic-programming.js";

function mulberry32(seed) {
    return () => {
        seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const randInt = (rand, lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));

/* ---------- independent references ---------- */
/** Binet's closed form, exact for n ≤ 70. */
function refFib(n) {
    const phi = (1 + Math.sqrt(5)) / 2;
    return Math.round((phi ** n - (1 - phi) ** n) / Math.sqrt(5));
}
/** Brute force over all 2^n subsets. */
function refKnapsack(weights, values, cap) {
    let best = 0;
    for (let mask = 0; mask < 1 << weights.length; mask++) {
        let w = 0, v = 0;
        for (let k = 0; k < weights.length; k++) if (mask & (1 << k)) { w += weights[k]; v += values[k]; }
        if (w <= cap && v > best) best = v;
    }
    return best;
}
/** Plain recursion on suffixes with a memo map. */
function refLcsLength(a, b) {
    const memo = new Map();
    const go = (i, j) => {
        if (i === a.length || j === b.length) return 0;
        const key = i * 100 + j;
        if (memo.has(key)) return memo.get(key);
        const r = a[i] === b[j] ? 1 + go(i + 1, j + 1) : Math.max(go(i + 1, j), go(i, j + 1));
        memo.set(key, r);
        return r;
    };
    return go(0, 0);
}
function isSubsequence(sub, s) {
    let k = 0;
    for (const ch of s) if (k < sub.length && ch === sub[k]) k++;
    return k === sub.length;
}

function checkCommon(steps, info, label) {
    assert.ok(steps.length > 0 && steps.length <= 400, `${label}: ${steps.length} steps`);
    for (const s of steps) {
        assert.ok(Number.isInteger(s.line) && s.line >= 1 && s.line <= info.pseudocode.length, `${label}: bad line ${s.line}`);
        assert.ok(info.stepTypes.includes(s.type), `${label}: unexpected type ${s.type}`);
        assert.ok(typeof s.message === "string" && s.message.length > 0);
        assert.ok(!/undefined|NaN/.test(s.message), `${label}: bad message "${s.message}"`);
    }
    assert.equal(steps.at(-1).type, "done");
}

/** Cells are written one at a time, in row-major order, and never change afterwards. */
function checkTableFill(steps, rows, cols, label) {
    const order = [];
    for (let i = 1; i < rows; i++) for (let j = 0; j < cols; j++) order.push([i, j]);
    let prev = null;
    let next = 0;
    for (const s of steps) {
        if (prev) {
            for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
                if (prev[i][j] !== null) assert.equal(s.table[i][j], prev[i][j], `${label}: cell [${i}][${j}] changed after being filled`);
            }
        }
        if (s.type === "fill") {
            const [ci, cj] = s.cell;
            while (next < order.length && prev[order[next][0]][order[next][1]] !== null) next++;
            assert.deepEqual(s.cell, order[next], `${label}: cells must be filled in row-major order`);
            assert.equal(prev[ci][cj], null, `${label}: cell [${ci}][${cj}] filled twice`);
            assert.notEqual(s.table[ci][cj], null);
            let changed = 0;
            for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) if (prev[i][j] !== s.table[i][j]) changed++;
            assert.equal(changed, 1, `${label}: exactly one cell per fill step`);
            for (const [si, sj] of s.sources) assert.notEqual(prev[si][sj], null, `${label}: source cell must already be filled`);
            next++;
        }
        prev = s.table;
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) assert.notEqual(prev[i][j], null, `${label}: table incomplete`);
}

function checkStack(steps, label) {
    let prev = 0;
    const open = [];
    for (const s of steps) {
        if (s.type === "call") { assert.equal(s.depth, prev + 1, label); open.push(s.frameId); }
        else if (s.type === "return") { assert.equal(s.depth, prev - 1, label); assert.equal(open.pop(), s.frameId, label); }
        else assert.equal(s.depth, prev, `${label}: ${s.type}`);
        assert.equal(s.callStack.length, s.depth);
        prev = s.depth;
    }
    assert.equal(open.length, 0, `${label}: unmatched calls`);
}

/* ---------- Fibonacci ---------- */
test("fibonacciMemo: 300 seeded inputs match Binet, 2n − 1 calls, memo cells set once", () => {
    const rand = mulberry32(2511);
    for (let round = 0; round < 300; round++) {
        const n = randInt(rand, 0, 20);
        const r = fibonacciMemo(n);
        assert.equal(r.ok, true);
        assert.equal(r.value, refFib(n), `fib(${n})`);
        checkCommon(r.steps, DP_INFO.fibonacciMemo, `memo(${n})`);
        checkStack(r.steps, `memo(${n})`);
        const last = r.steps.at(-1);
        assert.equal(last.calls, n === 0 ? 1 : 2 * n - 1);
        // fib(1) never needs fib(0); otherwise every value 0..n is computed exactly once.
        assert.equal(last.computes, n === 1 ? 1 : n + 1, "each value computed at most once");
        assert.equal(last.hits, n < 2 ? 0 : n - 2);
        for (let k = n === 1 ? 1 : 0; k <= n; k++) assert.equal(last.memo[k], refFib(k));
        for (let i = 1; i < r.steps.length; i++) {
            const a = r.steps[i - 1].memo, b = r.steps[i].memo;
            for (let k = 0; k <= n; k++) if (a[k] !== null) assert.equal(b[k], a[k], "memo entries never change");
            if (r.steps[i].type === "cache-hit") assert.notEqual(a[r.steps[i].index], null, "a hit reads a filled slot");
        }
    }
});

test("fibonacciTable: 300 seeded inputs match Binet, dp filled left to right", () => {
    const rand = mulberry32(2512);
    for (let round = 0; round < 300; round++) {
        const n = randInt(rand, 0, 20);
        const r = fibonacciTable(n);
        assert.equal(r.ok, true);
        assert.equal(r.value, refFib(n));
        checkCommon(r.steps, DP_INFO.fibonacciTable, `table(${n})`);
        const writes = r.steps.filter(s => s.type === "init" || s.type === "fill").map(s => s.index);
        assert.deepEqual(writes, Array.from({ length: n + 1 }, (_, k) => k), "dp[0..n] filled in order");
        for (const s of r.steps.filter(x => x.type === "fill")) {
            assert.equal(s.table[s.index], s.table[s.index - 1] + s.table[s.index - 2]);
        }
        assert.equal(r.steps.at(-1).table[n], r.value);
    }
});

test("fibonacci DP: hand examples and invalid input", () => {
    assert.equal(fibonacciMemo(10).value, 55);
    assert.equal(fibonacciTable(20).value, 6765);
    const hits = fibonacciMemo(5).steps.filter(s => s.type === "cache-hit").map(s => s.index);
    assert.deepEqual(hits, [1, 2, 3], "fib(5): the n − 2 branch is answered from the memo");
    for (const fn of [fibonacciMemo, fibonacciTable]) {
        for (const bad of [-1, 21, 3.5, "5", NaN, null]) {
            const x = fn(bad);
            assert.equal(x.ok, false);
            assert.equal(x.value, null);
            assert.deepEqual(x.steps, []);
        }
    }
});

/* ---------- knapsack ---------- */
test("knapsack01: 300 seeded inputs match brute force over all subsets", () => {
    const rand = mulberry32(2513);
    for (let round = 0; round < 300; round++) {
        const n = randInt(rand, 1, 6);
        const weights = Array.from({ length: n }, () => randInt(rand, 1, 10));
        const values = Array.from({ length: n }, () => randInt(rand, 1, 30));
        const cap = randInt(rand, 1, 15);
        const wb = weights.slice(), vb = values.slice();
        const r = knapsack01(weights, values, cap);
        const label = `knap(${weights};${values};${cap})`;
        assert.equal(r.ok, true);
        assert.deepEqual(weights, wb, "weights not mutated");
        assert.deepEqual(values, vb, "values not mutated");

        assert.equal(r.value.best, refKnapsack(weights, values, cap), label);
        const w = r.value.items.reduce((s, k) => s + weights[k], 0);
        const v = r.value.items.reduce((s, k) => s + values[k], 0);
        assert.ok(w <= cap, `${label}: chosen items overweight`);
        assert.equal(w, r.value.totalWeight);
        assert.equal(v, r.value.best, `${label}: chosen items must add up to the best value`);
        assert.equal(new Set(r.value.items).size, r.value.items.length);

        checkCommon(r.steps, DP_INFO.knapsack01, label);
        checkTableFill(r.steps, n + 1, cap + 1, label);
        assert.equal(r.steps.filter(s => s.type === "fill").length, n * (cap + 1));
        assert.equal(r.steps.filter(s => s.type === "traceback").length, n);
        const table = r.steps.at(-1).table;
        assert.equal(table[n][cap], r.value.best, "final cell = answer");
        // Every cell obeys the recurrence (independent check on the final table).
        for (let i = 1; i <= n; i++) for (let c = 0; c <= cap; c++) {
            const skip = table[i - 1][c];
            const expect = weights[i - 1] > c ? skip : Math.max(skip, values[i - 1] + table[i - 1][c - weights[i - 1]]);
            assert.equal(table[i][c], expect, `${label}: K[${i}][${c}]`);
        }
    }
});

test("knapsack01: hand examples, exact fit, nothing fits, invalid input", () => {
    const r = knapsack01([1, 3, 4, 5], [1, 4, 5, 7], 7);
    assert.deepEqual(r.value, { best: 9, items: [1, 2], totalWeight: 7 });
    const exact = knapsack01([5], [10], 5);
    assert.equal(exact.value.best, 10, "an item whose weight equals the capacity fits");
    const none = knapsack01([9, 8], [5, 5], 3);
    assert.deepEqual(none.value, { best: 0, items: [], totalWeight: 0 });
    const bad = [
        [[], [], 5], [[1, 2], [1], 5], [[0], [1], 5], [[1], [0], 5], [[1], [1], 0], [[1], [1], 16],
        [[1, 1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1, 1], 5], [[1.5], [1], 3], [["2"], [1], 3], [[2], [1], "3"], [null, [1], 3],
    ];
    for (const args of bad) {
        const x = knapsack01(...args);
        assert.equal(x.ok, false, JSON.stringify(args));
        assert.deepEqual(x.steps, []);
    }
});

/* ---------- LCS ---------- */
test("lcs: 300 seeded inputs match memoized recursion, sequence is common to both", () => {
    const rand = mulberry32(2514);
    for (let round = 0; round < 300; round++) {
        const alpha = "abcdefghijklmnopqrstuvwxyz".slice(0, randInt(rand, 2, 6));
        const mk = () => Array.from({ length: randInt(rand, 0, 8) }, () => alpha[Math.floor(rand() * alpha.length)]).join("");
        const a = mk(), b = mk();
        const r = lcs(a, b);
        const label = `lcs("${a}","${b}")`;
        assert.equal(r.ok, true);
        assert.equal(r.value.length, refLcsLength(a, b), label);
        assert.equal(r.value.sequence.length, r.value.length);
        assert.ok(isSubsequence(r.value.sequence, a) && isSubsequence(r.value.sequence, b), `${label}: "${r.value.sequence}" is not common`);
        checkCommon(r.steps, DP_INFO.lcs, label);
        checkTableFill(r.steps, a.length + 1, b.length + 1, label);
        assert.equal(r.steps.at(-1).table[a.length][b.length], r.value.length, "final cell = answer");
        // Traceback walks strictly up/left/diagonal from [m][n].
        const path = r.steps.at(-1).path;
        if (path.length) assert.deepEqual(path[0], [a.length, b.length]);
        for (let k = 1; k < path.length; k++) {
            const di = path[k - 1][0] - path[k][0], dj = path[k - 1][1] - path[k][1];
            assert.ok((di === 1 && dj === 0) || (di === 0 && dj === 1) || (di === 1 && dj === 1), `${label}: bad traceback move`);
        }
    }
});

test("lcs: hand examples and invalid input", () => {
    assert.deepEqual(lcs("abcbdab", "bdcaba").value, { length: 4, sequence: "bcba" });
    assert.deepEqual(lcs("abc", "abc").value, { length: 3, sequence: "abc" });
    assert.deepEqual(lcs("abc", "xyz").value, { length: 0, sequence: "" });
    assert.deepEqual(lcs("", "abc").value, { length: 0, sequence: "" });
    assert.deepEqual(lcs("", "").value, { length: 0, sequence: "" });
    for (const [a, b] of [["ABC", "a"], ["abc1", "a"], ["abcdefghi", "a"], [5, "a"], ["a", null], ["a b", "a"]]) {
        const x = lcs(a, b);
        assert.equal(x.ok, false, `${a}/${b}`);
        assert.deepEqual(x.steps, []);
    }
});

test("DP_INFO entries are complete", () => {
    for (const [key, info] of Object.entries(DP_INFO)) {
        assert.equal(typeof info.run, "function", key);
        assert.ok(info.pseudocode.length > 0, key);
        for (const f of ["best", "average", "worst", "space"]) assert.equal(typeof info.complexity[f], "string", `${key}.${f}`);
        assert.equal(typeof info.summary, "string", key);
    }
});
