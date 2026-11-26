// Unit tests for the Algorithm Techniques page input parsers (C25).
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitTokens, parseWhole, parseIntList, parseIntervals, parseLetters } from "../src/pages/techniques-input.js";
import { DP_LIMITS, knapsack01, lcs } from "../src/algorithms/dynamic-programming.js";
import { GREEDY_LIMITS, coinChange, activitySelection } from "../src/algorithms/greedy.js";
import { BACKTRACKING_LIMITS, subsetSum } from "../src/algorithms/backtracking.js";

test("splitTokens: commas, spaces and semicolons; empty text gives no tokens", () => {
    assert.deepEqual(splitTokens("1, 2 3;4,,  5"), ["1", "2", "3", "4", "5"]);
    assert.deepEqual(splitTokens("   "), []);
    assert.deepEqual(splitTokens(undefined), []);
});

test("parseWhole: accepts in-range integers with surrounding space", () => {
    assert.deepEqual(parseWhole(" 7 ", { label: "n", min: 0, max: 10 }), { ok: true, value: 7 });
    assert.deepEqual(parseWhole("0", { label: "n", min: 0, max: 10 }), { ok: true, value: 0 });
    assert.deepEqual(parseWhole("10", { label: "n", min: 0, max: 10 }), { ok: true, value: 10 });
});

test("parseWhole: rejects empty, decimals, words, exponent notation and out-of-range values", () => {
    const opts = { label: "n", min: 0, max: 10 };
    for (const bad of ["", "  ", "2.5", "abc", "1e1", "0x5", "5a", "+"]) {
        const r = parseWhole(bad, opts);
        assert.equal(r.ok, false, `accepted "${bad}"`);
        assert.match(r.error, /^n/);
    }
    assert.match(parseWhole("11", opts).error, /from 0 to 10 \(got 11\)/);
    assert.match(parseWhole("-1", opts).error, /got -1/);
});

test("parseIntList: parses lists, enforces count, range and uniqueness", () => {
    const opts = { label: "Coins", min: 1, max: 99, maxCount: 6, unique: true };
    assert.deepEqual(parseIntList("25, 10 5;1", opts), { ok: true, value: [25, 10, 5, 1] });
    assert.match(parseIntList("", opts).error, /at least one/);
    assert.match(parseIntList("1 2 3 4 5 6 7", opts).error, /at most 6 numbers \(got 7\)/);
    assert.match(parseIntList("1, x", opts).error, /"x" \(entry 2\)/);
    assert.match(parseIntList("1, 100", opts).error, /entry 2 is 100/);
    assert.match(parseIntList("0", opts).error, /from 1 to 99/);
    assert.match(parseIntList("5, 3, 5", opts).error, /5 appears more than once/);
    assert.deepEqual(parseIntList("5, 5", { ...opts, unique: false }), { ok: true, value: [5, 5] });
    assert.match(parseIntList("4", { ...opts, minCount: 2 }).error, /at least 2/);
});

test("parseIntervals: start-end pairs in several spellings", () => {
    const L = GREEDY_LIMITS.activities;
    assert.deepEqual(parseIntervals("1-4, 3-5 0-6", L), { ok: true, value: [[1, 4], [3, 5], [0, 6]] });
    assert.deepEqual(parseIntervals("[1, 4), (3,5) 2:9", L), { ok: true, value: [[1, 4], [3, 5], [2, 9]] });
    assert.deepEqual(parseIntervals("1 - 4; 5 – 7", L), { ok: true, value: [[1, 4], [5, 7]] });
});

test("parseIntervals: rejects malformed, reversed, empty, out-of-range and too many pairs", () => {
    const L = GREEDY_LIMITS.activities;
    assert.match(parseIntervals("", L).error, /at least one/);
    assert.match(parseIntervals("1-4, 7", L).error, /"7" \(activity 2\)/);
    assert.match(parseIntervals("5-5", L).error, /not before its end/);
    assert.match(parseIntervals("6-2", L).error, /not before its end/);
    assert.match(parseIntervals("1-100", L).error, /from 0 to 99/);
    assert.match(parseIntervals("a-b", L).error, /not a start-end pair/);
    const many = Array.from({ length: L.maxCount + 1 }, (_, i) => `${i}-${i + 1}`).join(", ");
    assert.match(parseIntervals(many, L).error, /at most 10 activities \(got 11\)/);
});

test("parseLetters: trims and lowercases, allows empty, rejects digits, spaces and long input", () => {
    const opts = { label: "First string", maxLength: DP_LIMITS.lcs.maxLength };
    assert.deepEqual(parseLetters("  AbC ", opts), { ok: true, value: "abc" });
    assert.deepEqual(parseLetters("", opts), { ok: true, value: "" });
    assert.match(parseLetters("ab c", opts).error, /only the letters a to z/);
    assert.match(parseLetters("ab1", opts).error, /only the letters a to z/);
    assert.match(parseLetters("é", opts).error, /only the letters a to z/);
    assert.match(parseLetters("abcdefghi", opts).error, /at most 8 letters \(got 9\)/);
});

test("page default inputs parse and run successfully", () => {
    const KS = DP_LIMITS.knapsack;
    const w = parseIntList("1, 3, 4, 5", { label: "Weights", min: 1, max: KS.maxWeight, maxCount: KS.maxItems });
    const v = parseIntList("1, 4, 5, 7", { label: "Values", min: 1, max: KS.maxValue, maxCount: KS.maxItems });
    const cap = parseWhole("7", { label: "Capacity", min: 1, max: KS.maxCapacity });
    const ks = knapsack01(w.value, v.value, cap.value);
    assert.equal(ks.ok, true);
    assert.equal(ks.value.best, 9);

    const a = parseLetters("abcbdab", { label: "a", maxLength: 8 });
    const b = parseLetters("bdcaba", { label: "b", maxLength: 8 });
    assert.equal(lcs(a.value, b.value).value.length, 4);

    const C = GREEDY_LIMITS.coins;
    const coins = parseIntList("1, 3, 4", { label: "Coins", min: 1, max: C.maxCoin, maxCount: C.maxKinds, unique: true });
    const cc = coinChange(coins.value, 6);
    assert.equal(cc.value.greedyOptimal, false);

    const acts = parseIntervals("1-4, 3-5, 0-6, 5-7, 3-9, 5-9, 6-10, 8-11", GREEDY_LIMITS.activities);
    assert.equal(activitySelection(acts.value).value.count, 3);

    const S = BACKTRACKING_LIMITS.subsetSum;
    const nums = parseIntList("3, 34, 4, 12, 5, 2", { label: "Numbers", min: 1, max: S.maxItem, maxCount: S.maxItems });
    assert.equal(nums.ok, true);
    assert.equal(subsetSum(nums.value, 9).value.found, true);
});
