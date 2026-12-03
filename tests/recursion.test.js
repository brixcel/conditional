import { test } from "node:test";
import assert from "node:assert/strict";
import {
    RECURSION_INFO,
    factorial,
    fibonacciNaive,
    towerOfHanoi,
} from "../src/algorithms/recursion.js";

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
function refFactorial(n) {
    let p = 1;
    for (let k = 2; k <= n; k++) p *= k;
    return p;
}
function refFib(n) {
    let a = 0, b = 1;
    for (let k = 0; k < n; k++) [a, b] = [b, a + b];
    return a;
}
/** Iterative Hanoi: the smallest disc cycles in a fixed direction, alternating with the only other legal move. */
function refHanoi(n) {
    const pegs = { A: [], B: [], C: [] };
    for (let d = n; d >= 1; d--) pegs.A.push(d);
    const cycle = n % 2 === 0 ? ["A", "B", "C"] : ["A", "C", "B"];
    const moves = [];
    let small = 0;
    const total = 2 ** n - 1;
    const move = (from, to) => {
        const disc = pegs[from].pop();
        pegs[to].push(disc);
        moves.push({ disc, from, to });
    };
    while (moves.length < total) {
        const next = (small + 1) % 3;
        move(cycle[small], cycle[next]);
        small = next;
        if (moves.length === total) break;
        const others = cycle.filter((_, k) => k !== small);
        const [p, q] = others;
        const tp = pegs[p].at(-1);
        const tq = pegs[q].at(-1);
        if (tp === undefined) move(q, p);
        else if (tq === undefined || tp < tq) move(p, q);
        else move(q, p);
    }
    return moves;
}

/* ---------- shared invariants ---------- */
function checkCommon(steps, info, label) {
    assert.ok(steps.length > 0, `${label}: no steps`);
    assert.ok(steps.length <= 400, `${label}: ${steps.length} steps exceeds the 400 budget`);
    for (const s of steps) {
        assert.ok(Number.isInteger(s.line) && s.line >= 1 && s.line <= info.pseudocode.length, `${label}: bad line ${s.line}`);
        assert.ok(info.stepTypes.includes(s.type), `${label}: unexpected step type ${s.type}`);
        assert.equal(typeof s.message, "string");
        assert.ok(s.message.length > 0, `${label}: empty message`);
        assert.ok(!/undefined|NaN/.test(s.message), `${label}: bad message "${s.message}"`);
    }
    assert.equal(steps.at(-1).type, "done");
}

/** Every call pushes exactly one frame, every return pops exactly one; ids are balanced. */
function checkStack(steps, label) {
    let prevDepth = 0;
    const open = [];
    let calls = 0;
    let returns = 0;
    for (const s of steps) {
        assert.equal(s.depth, s.callStack.length, `${label}: depth must equal stack size`);
        if (s.type === "call") {
            calls++;
            assert.equal(s.depth, prevDepth + 1, `${label}: call must push one frame`);
            assert.equal(s.callStack[0].id, s.frameId, `${label}: new frame must be on top`);
            if (open.length) assert.equal(s.callStack[0].parentId, open.at(-1), `${label}: parent must be caller`);
            open.push(s.frameId);
        } else if (s.type === "return") {
            returns++;
            assert.equal(s.depth, prevDepth - 1, `${label}: return must pop one frame`);
            assert.equal(open.pop(), s.frameId, `${label}: return must match the most recent open call`);
            assert.ok(s.callStack.every(f => f.id !== s.frameId), `${label}: returned frame still on the stack`);
        } else {
            assert.equal(s.depth, prevDepth, `${label}: ${s.type} must not change the stack`);
        }
        assert.equal(s.calls, calls, `${label}: running call count`);
        prevDepth = s.depth;
    }
    assert.equal(calls, returns, `${label}: every call needs a matching return`);
    assert.equal(open.length, 0);
    assert.equal(steps.at(-1).callStack.length, 0);
    return calls;
}

/* ---------- factorial ---------- */
test("factorial: 300 seeded inputs match iterative factorial, stack balanced", () => {
    const rand = mulberry32(2501);
    for (let round = 0; round < 300; round++) {
        const n = randInt(rand, 0, 10);
        const r = factorial(n);
        assert.equal(r.ok, true);
        assert.equal(r.value, refFactorial(n), `fact(${n})`);
        checkCommon(r.steps, RECURSION_INFO.factorial, `fact(${n})`);
        const calls = checkStack(r.steps, `fact(${n})`);
        assert.equal(calls, Math.max(n, 1), "fact makes n calls (1 for n = 0)");
        assert.equal(r.steps.at(-1).maxDepth, Math.max(n, 1));
        const baseCases = r.steps.filter(s => s.type === "base-case");
        assert.equal(baseCases.length, 1);
        // Each return value equals k! for its argument.
        for (const s of r.steps.filter(x => x.type === "return")) {
            const node = s.tree.find(t => t.id === s.frameId);
            assert.equal(s.returned.value, refFactorial(node.arg));
            assert.equal(node.status, "returned");
        }
    }
});

test("factorial: hand examples and invalid input", () => {
    assert.equal(factorial(0).value, 1);
    assert.equal(factorial(1).value, 1);
    assert.equal(factorial(5).value, 120);
    assert.equal(factorial(10).value, 3628800);
    const five = factorial(5).steps;
    // Stack peaks at fact(5) .. fact(1), top first.
    const peak = five.find(s => s.type === "base-case");
    assert.deepEqual(peak.callStack.map(f => f.label), ["fact(1)", "fact(2)", "fact(3)", "fact(4)", "fact(5)"]);
    assert.match(five.at(-1).message, /5! = 120/);
    for (const bad of [-1, 11, 2.5, "3", NaN, null, undefined, Infinity]) {
        const r = factorial(bad);
        assert.equal(r.ok, false, `fact(${bad}) must fail`);
        assert.equal(typeof r.error, "string");
        assert.equal(r.value, null);
        assert.deepEqual(r.steps, []);
    }
});

/* ---------- naive Fibonacci ---------- */
test("fibonacciNaive: 300 seeded inputs match iterative fib, full call tree recorded", () => {
    const rand = mulberry32(2502);
    for (let round = 0; round < 300; round++) {
        const n = randInt(rand, 0, 8);
        const r = fibonacciNaive(n);
        assert.equal(r.ok, true);
        assert.equal(r.value, refFib(n), `fib(${n})`);
        checkCommon(r.steps, RECURSION_INFO.fibonacciNaive, `fib(${n})`);
        const calls = checkStack(r.steps, `fib(${n})`);
        assert.equal(calls, 2 * refFib(n + 1) - 1, "naive fib makes 2·fib(n+1) − 1 calls");

        const tree = r.steps.at(-1).tree;
        assert.equal(tree.length, calls);
        const ids = new Set();
        for (const node of tree) {
            if (node.parentId === null) assert.equal(node.id, 0);
            else assert.ok(ids.has(node.parentId), "parent must be created before child");
            ids.add(node.id);
            assert.equal(node.status, "returned");
            assert.equal(node.value, refFib(node.arg), `tree value for fib(${node.arg})`);
            const kids = tree.filter(k => k.parentId === node.id).map(k => k.arg);
            assert.deepEqual(kids, node.arg < 2 ? [] : [node.arg - 1, node.arg - 2], "children are n − 1 then n − 2");
        }
        // Tree snapshots only grow.
        for (let i = 1; i < r.steps.length; i++) {
            assert.ok(r.steps[i].tree.length >= r.steps[i - 1].tree.length);
        }
    }
});

test("fibonacciNaive: hand example fib(6) and invalid input", () => {
    const r = fibonacciNaive(6);
    assert.equal(r.value, 8);
    assert.equal(r.steps.at(-1).calls, 25);
    assert.equal(r.steps.at(-1).maxDepth, 6);
    assert.deepEqual(r.steps.at(-1).callCounts, [5, 8, 5, 3, 2, 1, 1]);
    assert.match(r.steps.at(-1).message, /fib\(2\) alone was computed 5 times/);
    for (const bad of [-1, 9, 1.5, "4", NaN]) {
        const x = fibonacciNaive(bad);
        assert.equal(x.ok, false);
        assert.deepEqual(x.steps, []);
    }
});

/* ---------- Tower of Hanoi ---------- */
test("towerOfHanoi: 300 seeded inputs match the iterative solution, every move legal, 2^n − 1 moves", () => {
    const rand = mulberry32(2503);
    for (let round = 0; round < 300; round++) {
        const n = randInt(rand, 1, 5);
        const r = towerOfHanoi(n);
        assert.equal(r.ok, true);
        const expected = refHanoi(n);
        assert.deepEqual(r.value.moves, expected, `hanoi(${n}) move sequence`);
        assert.equal(r.value.moveCount, 2 ** n - 1);
        checkCommon(r.steps, RECURSION_INFO.towerOfHanoi, `hanoi(${n})`);
        checkStack(r.steps, `hanoi(${n})`);

        // Replay moves independently and compare with every peg snapshot.
        const pegs = { A: [], B: [], C: [] };
        for (let d = n; d >= 1; d--) pegs.A.push(d);
        let moves = 0;
        for (const s of r.steps) {
            if (s.type === "move") {
                const { disc, from, to } = s.move;
                assert.equal(pegs[from].at(-1), disc, "moved disc must be on top of its peg");
                const under = pegs[to].at(-1);
                assert.ok(under === undefined || under > disc, `illegal move: disc ${disc} onto ${under}`);
                pegs[to].push(pegs[from].pop());
                moves++;
            }
            assert.deepEqual(s.pegs, pegs, "peg snapshot matches replay");
            assert.equal(s.moves, moves);
            for (const peg of ["A", "B", "C"]) {
                for (let k = 1; k < s.pegs[peg].length; k++) assert.ok(s.pegs[peg][k] < s.pegs[peg][k - 1], "bottom-first, decreasing");
            }
        }
        assert.equal(moves, 2 ** n - 1);
        assert.deepEqual(r.steps.at(-1).pegs, { A: [], B: [], C: Array.from({ length: n }, (_, k) => n - k) });
    }
});

test("towerOfHanoi: hand example n = 2 and invalid input", () => {
    const r = towerOfHanoi(2);
    assert.deepEqual(r.value.moves, [
        { disc: 1, from: "A", to: "B" },
        { disc: 2, from: "A", to: "C" },
        { disc: 1, from: "B", to: "C" },
    ]);
    assert.deepEqual(r.steps.map(s => s.type), ["call", "call", "move", "return", "move", "call", "move", "return", "return", "done"]);
    for (const bad of [0, 6, -2, 2.5, "3", null]) {
        const x = towerOfHanoi(bad);
        assert.equal(x.ok, false);
        assert.deepEqual(x.steps, []);
    }
});

test("RECURSION_INFO entries are complete", () => {
    for (const [key, info] of Object.entries(RECURSION_INFO)) {
        assert.equal(typeof info.name, "string", key);
        assert.equal(typeof info.run, "function", key);
        assert.ok(info.pseudocode.length > 0, key);
        for (const f of ["best", "average", "worst", "space"]) assert.equal(typeof info.complexity[f], "string", `${key}.${f}`);
        assert.equal(typeof info.summary, "string", key);
    }
});
