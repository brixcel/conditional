import { test } from "node:test";
import assert from "node:assert/strict";
import { BACKTRACKING_INFO, nQueens, subsetSum } from "../src/algorithms/backtracking.js";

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
function attacks(r1, c1, r2, c2) {
    return r1 === r2 || c1 === c2 || Math.abs(r1 - r2) === Math.abs(c1 - c2);
}
function validBoard(queens) {
    for (let i = 0; i < queens.length; i++) {
        if (!Number.isInteger(queens[i]) || queens[i] < 0 || queens[i] >= queens.length) return false;
        for (let j = i + 1; j < queens.length; j++) if (attacks(i, queens[i], j, queens[j])) return false;
    }
    return true;
}
/** First valid placement in lexicographic order, by enumerating all n^n boards. */
function refFirstQueens(n) {
    const board = new Array(n).fill(0);
    for (;;) {
        if (validBoard(board)) return board.slice();
        let k = n - 1;
        while (k >= 0 && board[k] === n - 1) { board[k] = 0; k--; }
        if (k < 0) return null;
        board[k]++;
    }
}
function refSubsetExists(nums, target) {
    for (let mask = 0; mask < 1 << nums.length; mask++) {
        let s = 0;
        for (let k = 0; k < nums.length; k++) if (mask & (1 << k)) s += nums[k];
        if (s === target) return true;
    }
    return false;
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

/* ---------- N-Queens ---------- */
test("nQueens: 300 seeded n match the first brute-force solution; board valid; every step honest", () => {
    const rand = mulberry32(2531);
    const refs = {};
    for (let round = 0; round < 300; round++) {
        const n = randInt(rand, 4, 6);
        refs[n] ??= refFirstQueens(n);
        const r = nQueens(n);
        assert.equal(r.ok, true);
        assert.ok(validBoard(r.value), `n=${n}: returned board ${r.value} has attacking queens`);
        assert.deepEqual(r.value, refs[n], `n=${n}: first solution in row/column order`);
        checkCommon(r.steps, BACKTRACKING_INFO.nQueens, `queens(${n})`);

        let prev = new Array(n).fill(null);
        let placements = 0, conflicts = 0, backtracks = 0;
        for (const s of r.steps) {
            const placed = prev.map((c, row) => ({ row, col: c })).filter(q => q.col !== null);
            if (s.type === "place") {
                placements++;
                const { row, col } = s.cell;
                assert.ok(placed.every(q => !attacks(q.row, q.col, row, col)), `n=${n}: placed onto an attacked square`);
                assert.equal(s.queens[row], col);
            } else if (s.type === "conflict") {
                conflicts++;
                const { row, col } = s.cell;
                const a = s.attacker;
                assert.equal(prev[a.row], a.col, "attacker is a queen on the board");
                assert.ok(attacks(a.row, a.col, row, col), "attacker really attacks the square");
                assert.equal(a.kind, a.col === col ? "column" : "diagonal");
                assert.ok(placed.some(q => attacks(q.row, q.col, row, col)));
                assert.deepEqual(s.queens, prev);
            } else if (s.type === "backtrack") {
                backtracks++;
                assert.equal(prev[s.cell.row], s.cell.col);
                assert.equal(s.queens[s.cell.row], null);
            }
            // Queens fill a prefix of the rows, and the board on screen never has an attack.
            const k = s.queens.indexOf(null);
            if (k !== -1) assert.ok(s.queens.slice(k).every(c => c === null), "queens occupy a row prefix");
            const onBoard = s.queens.map((col, row) => ({ row, col })).filter(q => q.col !== null);
            for (let i = 0; i < onBoard.length; i++) for (let j = i + 1; j < onBoard.length; j++) {
                assert.ok(!attacks(onBoard[i].row, onBoard[i].col, onBoard[j].row, onBoard[j].col), "no two queens on the board attack");
            }
            assert.equal(s.placements, placements);
            assert.equal(s.conflicts, conflicts);
            assert.equal(s.backtracks, backtracks);
            prev = s.queens;
        }
        assert.equal(r.steps.filter(s => s.type === "solution").length, 1);
    }
});

test("nQueens: hand example n = 4 and invalid input", () => {
    const r = nQueens(4);
    assert.deepEqual(r.value, [1, 3, 0, 2]);
    assert.deepEqual(r.steps.slice(0, 3).map(s => s.type), ["start", "place", "conflict"]);
    assert.deepEqual(r.steps[2].attacker, { row: 0, col: 0, kind: "column" });
    assert.deepEqual(r.steps[3].attacker, { row: 0, col: 0, kind: "diagonal" });
    assert.equal(nQueens(5).steps.at(-1).backtracks, 0, "n = 5 needs no backtracking");
    for (const bad of [3, 7, 0, -4, 4.5, "4", null, NaN]) {
        const x = nQueens(bad);
        assert.equal(x.ok, false);
        assert.deepEqual(x.steps, []);
    }
});

/* ---------- subset sum ---------- */
test("subsetSum: 300 seeded inputs match brute-force existence; subset adds up; prunes are honest", () => {
    const rand = mulberry32(2532);
    let found = 0;
    for (let round = 0; round < 300; round++) {
        const n = randInt(rand, 1, 8);
        const big = rand() < 0.5;
        const nums = Array.from({ length: n }, () => randInt(rand, 1, big ? 50 : 12));
        const target = randInt(rand, 1, 50);
        const before = nums.slice();
        const r = subsetSum(nums, target);
        const label = `subset(${nums};${target})`;
        assert.equal(r.ok, true);
        assert.deepEqual(nums, before, "input not mutated");

        assert.equal(r.value.found, refSubsetExists(nums, target), label);
        if (r.value.found) {
            found++;
            assert.equal(new Set(r.value.subset).size, r.value.subset.length);
            assert.ok(r.value.subset.every(k => k >= 0 && k < n));
            assert.deepEqual(r.value.values, r.value.subset.map(k => nums[k]));
            assert.equal(r.value.values.reduce((s, x) => s + x, 0), target, `${label}: subset must add up`);
        } else {
            assert.deepEqual(r.value.subset, []);
        }

        checkCommon(r.steps, BACKTRACKING_INFO.subsetSum, label);
        const tree = r.steps.at(-1).tree;
        const seen = new Set();
        for (const node of tree) {
            if (node.parentId !== null) {
                assert.ok(seen.has(node.parentId), "parent created before child");
                const parent = tree[node.parentId];
                assert.equal(node.index, parent.index + 1);
                assert.equal(node.sum, parent.sum + (node.decision === "include" ? node.item : 0));
            }
            seen.add(node.id);
        }
        for (const s of r.steps) {
            const pathSum = s.chosen.reduce((x, k) => x + nums[k], 0);
            if (["include", "found", "prune", "dead-end"].includes(s.type)) assert.equal(pathSum, s.sum, `${label}: chosen path matches node sum`);
            if (s.type === "prune") assert.ok(s.sum > target);
            if (s.type === "found") assert.equal(s.sum, target);
            if (s.type === "dead-end") assert.ok(s.sum < target);
        }
        assert.equal(r.steps.filter(s => s.type === "found").length, r.value.found ? 1 : 0);
    }
    assert.ok(found > 50 && found < 290, `seeded inputs should mix found and not found (found ${found})`);
});

test("subsetSum: hand examples, worst-case step budget and invalid input", () => {
    const r = subsetSum([3, 34, 4, 12, 5, 2], 9);
    assert.equal(r.value.found, true);
    assert.equal(r.value.values.reduce((s, x) => s + x, 0), 9);
    assert.equal(subsetSum([3, 34, 4, 12, 5, 2], 30).value.found, false);
    assert.equal(subsetSum([50], 50).value.found, true);
    assert.equal(subsetSum([1, 1, 1, 1, 1, 1, 1, 1], 50).value.found, false);
    assert.ok(subsetSum([4, 10, 8, 6, 10, 6, 10, 10], 33).steps.length <= 400);
    for (const args of [[[], 5], [[0], 5], [[51], 5], [[1, 2, 3, 4, 5, 6, 7, 8, 9], 5], [[1], 0], [[1], 51], [[1.5], 3], [["1"], 1], [[1], "1"]]) {
        const x = subsetSum(...args);
        assert.equal(x.ok, false, JSON.stringify(args));
        assert.deepEqual(x.steps, []);
    }
});

test("BACKTRACKING_INFO entries are complete", () => {
    for (const [key, info] of Object.entries(BACKTRACKING_INFO)) {
        assert.equal(typeof info.run, "function", key);
        assert.ok(info.pseudocode.length > 0, key);
        for (const f of ["best", "average", "worst", "space"]) assert.equal(typeof info.complexity[f], "string", `${key}.${f}`);
        assert.equal(typeof info.summary, "string", key);
    }
});
