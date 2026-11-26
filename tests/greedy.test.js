import { test } from "node:test";
import assert from "node:assert/strict";
import { GREEDY_INFO, coinChange, activitySelection } from "../src/algorithms/greedy.js";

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
function refGreedy(coins, amount) {
    const picked = [];
    let rem = amount;
    for (const c of coins.slice().sort((x, y) => y - x)) {
        while (rem >= c) { picked.push(c); rem -= c; }
    }
    return { picked, rem };
}
/** Fewest coins by breadth-first search over remaining amounts (shortest path); null if impossible. */
function refOptimal(coins, amount) {
    const dist = new Map([[amount, 0]]);
    const queue = [amount];
    while (queue.length) {
        const r = queue.shift();
        if (r === 0) return dist.get(0);
        for (const c of coins) {
            const nr = r - c;
            if (nr >= 0 && !dist.has(nr)) { dist.set(nr, dist.get(r) + 1); queue.push(nr); }
        }
    }
    return null;
}
/** Largest set of pairwise non-overlapping half-open intervals, by brute force over all subsets. */
function refMaxActivities(intervals) {
    let best = 0;
    for (let mask = 0; mask < 1 << intervals.length; mask++) {
        const pick = intervals.filter((_, k) => mask & (1 << k));
        if (pick.length <= best) continue;
        if (compatible(pick)) best = pick.length;
    }
    return best;
}
function compatible(list) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]];
        if (a[0] < b[1] && b[0] < a[1]) return false;
    }
    return true;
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

/* ---------- coin change ---------- */
test("coinChange: 300 seeded inputs match reference greedy and brute-force optimum", () => {
    const rand = mulberry32(2521);
    let notOptimal = 0;
    for (let round = 0; round < 300; round++) {
        const kinds = randInt(rand, 1, 6);
        const set = new Set();
        if (rand() < 0.6) set.add(1);
        while (set.size < kinds) set.add(randInt(rand, 1, 30));
        const coins = [...set].sort(() => rand() - 0.5);
        const before = coins.slice();
        const amount = randInt(rand, 0, 99);
        const label = `coins(${coins};${amount})`;
        const r = coinChange(coins, amount);
        assert.equal(r.ok, true);
        assert.deepEqual(coins, before, "coins not mutated");

        const g = refGreedy(coins, amount);
        assert.deepEqual(r.value.coins, g.picked, `${label}: greedy picks`);
        assert.equal(r.value.remaining, g.rem);
        assert.equal(r.value.success, g.rem === 0);
        const opt = refOptimal(coins, amount);
        if (opt === null) {
            assert.equal(r.value.optimal, null, `${label}: optimum should be impossible`);
        } else {
            assert.equal(r.value.optimal.count, opt, `${label}: optimal count`);
            assert.equal(r.value.optimal.coins.length, opt);
            assert.equal(r.value.optimal.coins.reduce((s, c) => s + c, 0), amount);
            assert.ok(r.value.optimal.coins.every(c => coins.includes(c)));
        }
        const expectOptimal = opt === null ? g.rem !== 0 : g.rem === 0 && g.picked.length === opt;
        assert.equal(r.value.greedyOptimal, expectOptimal, `${label}: greedyOptimal flag`);
        if (!expectOptimal) notOptimal++;

        checkCommon(r.steps, GREEDY_INFO.coinChange, label);
        const last = r.steps.at(-1);
        assert.equal(last.greedyOptimal, expectOptimal);
        assert.equal(/NOT optimal/.test(last.message), !expectOptimal, `${label}: final message must say whether greedy was optimal`);
        let prevRem = amount;
        for (const s of r.steps) {
            assert.equal(s.taken.reduce((x, c) => x + c, 0) + s.remaining, amount, "taken + remaining = amount");
            assert.ok(s.remaining <= prevRem, "remaining never grows");
            if (s.type === "take") assert.equal(s.taken.at(-1), s.coins[s.coinIndex]);
            prevRem = s.remaining;
        }
    }
    assert.ok(notOptimal > 10, `seeded inputs should include non-optimal greedy cases (got ${notOptimal})`);
});

test("coinChange: hand examples and invalid input", () => {
    const a = coinChange([1, 3, 4], 6);
    assert.deepEqual(a.value.coins, [4, 1, 1]);
    assert.equal(a.value.greedyOptimal, false);
    assert.deepEqual(a.value.optimal, { count: 2, coins: [3, 3] });
    assert.match(a.steps.at(-1).message, /NOT optimal/);

    const us = coinChange([25, 10, 5, 1], 63);
    assert.deepEqual(us.value.coins, [25, 25, 10, 1, 1, 1]);
    assert.equal(us.value.greedyOptimal, true);

    const stuck = coinChange([4, 3], 6);
    assert.equal(stuck.value.success, false);
    assert.equal(stuck.value.greedyOptimal, false);
    assert.ok(stuck.steps.some(s => s.type === "stuck"));

    const impossible = coinChange([5, 3], 7);
    assert.equal(impossible.value.optimal, null);
    assert.equal(impossible.value.greedyOptimal, true);

    assert.equal(coinChange([1, 2], 0).value.count, 0);
    for (const args of [[[], 5], [[1, 1], 5], [[0, 1], 5], [[1, 2, 3, 4, 5, 6, 7], 5], [[1], 100], [[1], -1], [[1.5], 3], [["1"], 3], [[1], "3"]]) {
        const x = coinChange(...args);
        assert.equal(x.ok, false, JSON.stringify(args));
        assert.deepEqual(x.steps, []);
    }
});

/* ---------- activity selection ---------- */
test("activitySelection: 300 seeded inputs match brute-force maximum, selections never overlap", () => {
    const rand = mulberry32(2522);
    for (let round = 0; round < 300; round++) {
        const n = randInt(rand, 1, 10);
        const intervals = Array.from({ length: n }, () => {
            const s = randInt(rand, 0, 22);
            return [s, s + randInt(rand, 1, 8)];
        });
        const before = JSON.stringify(intervals);
        const r = activitySelection(intervals);
        const label = `acts(${before})`;
        assert.equal(r.ok, true);
        assert.equal(JSON.stringify(intervals), before, "input not mutated");

        assert.equal(r.value.count, refMaxActivities(intervals), label);
        assert.equal(r.value.selected.length, r.value.count);
        assert.equal(new Set(r.value.selected).size, r.value.count);
        assert.ok(compatible(r.value.selected.map(k => intervals[k])), `${label}: selected activities overlap`);

        checkCommon(r.steps, GREEDY_INFO.activitySelection, label);
        const ends = r.steps[0].activities.map(a => a.end);
        for (let k = 1; k < ends.length; k++) assert.ok(ends[k] >= ends[k - 1], "sorted by finish time");
        for (const s of r.steps) {
            if (s.type === "reject") {
                const cur = s.activities[s.current];
                assert.ok(cur.start < s.lastEnd, "reject only when it starts before the last finish");
                const other = intervals[s.conflictWith];
                assert.ok(cur.start < other[1] && other[0] < cur.end, "conflictWith really overlaps");
            }
            if (s.type === "select") assert.equal(s.lastEnd, s.activities[s.current].end);
        }
        assert.equal(r.steps.filter(s => s.type === "consider").length, n);
    }
});

test("activitySelection: hand examples and invalid input", () => {
    const r = activitySelection([[1, 4], [3, 5], [0, 6], [5, 7], [3, 9], [5, 9], [6, 10], [8, 11], [8, 12], [2, 14]]);
    assert.deepEqual(r.value, { selected: [0, 3, 7], count: 3 });
    // Touching intervals are compatible because they are half-open.
    assert.equal(activitySelection([[0, 2], [2, 4], [4, 6]]).value.count, 3);
    assert.equal(activitySelection([[0, 10], [1, 2], [3, 4]]).value.count, 2);
    for (const bad of [[], [[3, 3]], [[5, 2]], [[0, 100]], [[-1, 2]], [[1]], [[1, 2, 3]], [[1.5, 2]], "x", Array.from({ length: 11 }, () => [0, 1])]) {
        const x = activitySelection(bad);
        assert.equal(x.ok, false, JSON.stringify(bad));
        assert.deepEqual(x.steps, []);
    }
});

test("GREEDY_INFO entries are complete", () => {
    for (const [key, info] of Object.entries(GREEDY_INFO)) {
        assert.equal(typeof info.run, "function", key);
        assert.ok(info.pseudocode.length > 0, key);
        for (const f of ["best", "average", "worst", "space"]) assert.equal(typeof info.complexity[f], "string", `${key}.${f}`);
        assert.equal(typeof info.summary, "string", key);
    }
});
