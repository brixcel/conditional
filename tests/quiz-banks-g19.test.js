import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { validateBank, prepareQuiz, grade, normalizeAnswer } from "../src/quiz/quiz.js";
import { factorial, fibonacciNaive, towerOfHanoi, RECURSION_INFO } from "../src/algorithms/recursion.js";
import { fibonacciMemo, fibonacciTable, knapsack01, lcs, DP_INFO } from "../src/algorithms/dynamic-programming.js";
import { coinChange, activitySelection, GREEDY_INFO } from "../src/algorithms/greedy.js";
import { nQueens, subsetSum, BACKTRACKING_INFO } from "../src/algorithms/backtracking.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const QUIZZES_DIR = path.join(ROOT, "content", "quizzes");

const REQUIRED_TYPES = ["mcq", "multi", "truefalse", "predict", "complexity"];
const REQUIRED_DIFFS = ["easy", "medium", "hard"];

function loadBank(id) {
  const file = path.join(QUIZZES_DIR, `${id}.json`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function getQuestion(bank, id) {
  const q = bank.questions.find((item) => item.id === id);
  assert.ok(q, `Expected question "${id}" in bank "${bank.id}"`);
  return q;
}

function assertAllPredictsCovered(bank, verifiedPredictIds) {
  const actual = bank.questions.filter((q) => q.type === "predict").map((q) => q.id).sort();
  const covered = [...verifiedPredictIds].sort();
  assert.deepEqual(
    covered,
    actual,
    `Bank "${bank.id}" must verify every predict question in tests/quiz-banks-g19.test.js`
  );
}

function assertSameSet(actual, expected, msg) {
  assert.deepEqual([...actual].sort(), [...expected].sort(), msg);
}

/* =========================================================================
   1. Structural & contract checks for G19 quiz bank "techniques"
   ========================================================================= */

test('G19 quiz bank "techniques" meets schema, count, review, type, and difficulty contracts', () => {
  const bank = loadBank("techniques");
  assert.equal(bank.id, "techniques");
  assert.ok("reviewed" in bank, 'techniques.json must include a reviewed field');

  const v = validateBank(bank);
  assert.equal(v.ok, true, `techniques.json validation failed: ${v.errors.join("; ")}`);

  assert.ok(
    bank.questions.length >= 12 && bank.questions.length <= 16,
    `techniques.json must have 12–16 questions, got ${bank.questions.length}`
  );

  const types = new Set(bank.questions.map((q) => q.type));
  for (const t of REQUIRED_TYPES) {
    assert.ok(types.has(t), `techniques.json missing question type "${t}"`);
  }

  const diffs = new Set(bank.questions.map((q) => q.difficulty));
  for (const d of REQUIRED_DIFFS) {
    assert.ok(diffs.has(d), `techniques.json missing difficulty "${d}"`);
  }

  for (const seed of [1, 7, 42]) {
    const quiz = prepareQuiz(bank, { seed, count: bank.questions.length, shuffleChoices: true });
    for (const q of quiz.questions) {
      const submission =
        q.type === "multi" ? q.answerIndices
          : (q.type === "mcq" || q.type === "complexity") ? q.answerIndex
            : (q.type === "predict" && Array.isArray(q.answer)) ? q.answer[0]
              : q.answer;
      const g = grade(q, submission);
      assert.equal(g.correct, true, `${q.id} failed self-grade on seed ${seed}`);
      if (q.type === "multi") {
        assert.equal(
          grade(q, q.answerIndices.slice().reverse()).correct,
          true,
          `${q.id} multi grading should be order-insensitive on seed ${seed}`
        );
        assert.equal(
          grade(q, q.answerIndices.slice(1)).correct,
          false,
          `${q.id} partial multi selection must fail on seed ${seed}`
        );
      }
    }
  }
});

/* =========================================================================
   2. techniques — recompute all 6 predict + 9 additional module-backed answers
   ========================================================================= */

test("G19 techniques: all 6 predict questions and 9 additional questions match recursion, DP, greedy, and backtracking modules", () => {
  const bank = loadBank("techniques");
  const verifiedPredicts = [];

  // techniques-001 (predict, text): Tower of Hanoi moves for n = 4 -> "15"
  {
    const q = getQuestion(bank, "techniques-001");
    const r4 = towerOfHanoi(4);
    const r3 = towerOfHanoi(3);
    assert.equal(r4.ok, true);
    assert.equal(r3.value.moveCount, 7);
    const computed = String(r4.value.moveCount);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // techniques-002 (truefalse): Greedy coin change NOT always optimal -> false
  {
    const q = getQuestion(bank, "techniques-002");
    const failCase = coinChange([1, 3, 4], 6);
    const okCase = coinChange([1, 5, 10, 25], 63);
    assert.equal(failCase.ok, true);
    assert.equal(okCase.ok, true);
    assert.equal(okCase.value.greedyOptimal, true);
    assert.equal(failCase.value.greedyOptimal, q.answer);
  }

  // techniques-003 (complexity): memoized / table Fibonacci worst-case O(n)
  {
    const q = getQuestion(bank, "techniques-003");
    assert.equal(DP_INFO.fibonacciMemo.complexity.worst, q.answer);
    assert.equal(DP_INFO.fibonacciTable.complexity.worst, q.answer);
    assert.equal(RECURSION_INFO.fibonacciNaive.complexity.best, "O(φⁿ)");
  }

  // techniques-004 (mcq): factorial(5) call count and max stack depth
  {
    const q = getQuestion(bank, "techniques-004");
    const r = factorial(5);
    assert.equal(r.ok, true);
    assert.equal(r.value, 120);
    const done = r.steps.at(-1);
    const computed = `${done.calls} calls, maximum stack depth ${done.maxDepth}`;
    assert.equal(computed, q.answer);
  }

  // techniques-005 (predict, text): greedy coin count for [1, 3, 4], amount = 6 -> "3" (optimal is 2)
  {
    const q = getQuestion(bank, "techniques-005");
    const r = coinChange([1, 3, 4], 6);
    assert.equal(r.ok, true);
    assert.deepEqual(r.value.coins, [4, 1, 1]);
    assert.equal(r.value.optimal.count, 2);
    assert.deepEqual(r.value.optimal.coins, [3, 3]);
    assert.equal(r.value.greedyOptimal, false);
    const computed = String(r.value.count);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // techniques-006 (predict, text): naive fib(5) total calls -> "15" (memoized is 9)
  {
    const q = getQuestion(bank, "techniques-006");
    const naive = fibonacciNaive(5);
    const memo = fibonacciMemo(5);
    assert.equal(naive.ok, true);
    assert.equal(memo.ok, true);
    assert.equal(naive.value, 5);
    assert.equal(memo.value, 5);
    assert.equal(memo.steps.at(-1).calls, 9);
    const computed = String(naive.steps.at(-1).calls);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // techniques-007 (predict, text): 0/1 Knapsack weights [1,3,4,5], values [1,4,5,7], W=7 -> "9"
  {
    const q = getQuestion(bank, "techniques-007");
    const r = knapsack01([1, 3, 4, 5], [1, 4, 5, 7], 7);
    assert.equal(r.ok, true);
    assert.deepEqual(r.value.items, [1, 2]);
    assert.equal(r.value.totalWeight, 7);
    const computed = String(r.value.best);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // techniques-008 (predict, text): LCS("abcbdab", "bdcaba") length -> "4"
  {
    const q = getQuestion(bank, "techniques-008");
    const r = lcs("abcbdab", "bdcaba");
    assert.equal(r.ok, true);
    assert.equal(r.value.sequence, "bcba");
    const computed = String(r.value.length);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // techniques-009 (mcq): Activity Selection sorts by earliest finish time (verified against counterexamples)
  {
    const q = getQuestion(bank, "techniques-009");
    const cEarliestStart = [[0, 10], [1, 3], [4, 6]];
    const cShortestDur = [[0, 5], [4, 6], [5, 10]];
    const greedyRun = (acts, cmp) => {
      const sorted = acts.slice().sort(cmp);
      let count = 0;
      let lastEnd = -Infinity;
      for (const [s, e] of sorted) {
        if (s >= lastEnd) { count++; lastEnd = e; }
      }
      return count;
    };
    const optStart = activitySelection(cEarliestStart).value.count; // 2
    const optDur = activitySelection(cShortestDur).value.count; // 2
    const isOptimalChoice = {
      "Sort by earliest finish time": () =>
        GREEDY_INFO.activitySelection.pseudocode[0].includes("finish time") &&
        greedyRun(cEarliestStart, (a, b) => a[1] - b[1]) === optStart &&
        greedyRun(cShortestDur, (a, b) => a[1] - b[1]) === optDur,
      "Sort by earliest start time": () =>
        greedyRun(cEarliestStart, (a, b) => a[0] - b[0]) === optStart,
      "Sort by shortest duration": () =>
        greedyRun(cShortestDur, (a, b) => (a[1] - a[0]) - (b[1] - b[0])) === optDur,
      "Sort by latest finish time": () =>
        greedyRun(cEarliestStart, (a, b) => b[1] - a[1]) === optStart
    };
    const winning = q.choices.filter((c) => isOptimalChoice[c]());
    assert.deepEqual(winning, [q.answer]);
  }

  // techniques-011 (complexity): Activity Selection worst-case O(n log n)
  {
    const q = getQuestion(bank, "techniques-011");
    assert.equal(GREEDY_INFO.activitySelection.complexity.worst, q.answer);
  }

  // techniques-012 (truefalse): Subset Sum prunes safely when sum > target on positive numbers -> true
  {
    const q = getQuestion(bank, "techniques-012");
    const r = subsetSum([3, 34, 4, 12, 5, 2], 9);
    assert.equal(r.ok, true);
    const prunesOverTarget =
      r.value.found === true &&
      r.value.values.reduce((a, b) => a + b, 0) === 9 &&
      r.steps.some((s) => s.type === "prune" && s.sum > 9);
    assert.equal(prunesOverTarget, q.answer);
  }

  // techniques-013 (predict, list): first N-Queens solution for n = 4 -> "1, 3, 0, 2"
  {
    const q = getQuestion(bank, "techniques-013");
    const r = nQueens(4);
    assert.equal(r.ok, true);
    const computed = r.value.join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    assert.equal(grade(q, "[1,3,0,2]").correct, true);
    assert.equal(grade(q, "2, 0, 3, 1").correct, false);
    assert.equal(grade(q, "2, 4, 1, 3").correct, false);
    verifiedPredicts.push(q.id);
  }

  // techniques-014 (complexity): 0/1 Knapsack DP table time O(nW)
  {
    const q = getQuestion(bank, "techniques-014");
    assert.equal(DP_INFO.knapsack01.complexity.worst, q.answer);
  }

  // techniques-015 (truefalse): O(nW) is pseudo-polynomial, NOT polynomial in input bit length -> false
  {
    const q = getQuestion(bank, "techniques-015");
    const isTrulyPolynomial = !DP_INFO.knapsack01.complexity.note.toLowerCase().includes("pseudo-polynomial");
    assert.equal(isTrulyPolynomial, q.answer);
  }

  // techniques-016 (multi): verify naive recursion distractor fails directly against fibonacciNaive(6)
  {
    const q = getQuestion(bank, "techniques-016");
    const naive6 = fibonacciNaive(6);
    const memo6 = fibonacciMemo(6);
    const checkByChoice = {
      "Use Dynamic Programming when subproblems repeat and optimal solutions combine optimal subproblem answers": () =>
        memo6.steps.at(-1).calls < naive6.steps.at(-1).calls && memo6.value === naive6.value,
      "Use Greedy only when a local choice is provably safe and never needs to be undone": () =>
        coinChange([1, 3, 4], 6).value.greedyOptimal === false && coinChange([1, 5, 10, 25], 63).value.greedyOptimal === true,
      "Use Backtracking when searching under constraints by trying choices and undoing dead ends": () =>
        nQueens(4).steps.some((s) => s.type === "backtrack") && BACKTRACKING_INFO.nQueens.complexity.worst === "O(n!)",
      "Use naive recursion whenever subproblems overlap because it avoids storing a table and runs in O(n) time": () =>
        RECURSION_INFO.fibonacciNaive.complexity.worst.startsWith("O(n)")
    };
    const expected = q.choices.filter((c) => checkByChoice[c]());
    assertSameSet(expected, q.answer);
  }

  assertAllPredictsCovered(bank, verifiedPredicts);
});
