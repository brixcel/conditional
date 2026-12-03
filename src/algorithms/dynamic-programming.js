/**
 * Dynamic programming demos that record real execution steps.
 *
 * Each function really fills its memo or table and records a snapshot after
 * every cache check, cell write and traceback move. Messages that describe a
 * decision are built from values read before the write happens.
 *
 * Every public function returns
 *   { ok: true, value, steps }                   on success
 *   { ok: false, error, value: null, steps: [] } on invalid input
 *
 * fibonacciMemo steps:
 *   type: "call" | "cache-hit" | "base-case" | "store" | "return" | "done"
 *   { line, message, memo: (number|null)[], callStack: Frame[] (top first),
 *     activeId, depth, calls, hits, computes, frameId?, returned?: { id, value },
 *     index?: number  // memo slot read or written }
 *
 * fibonacciTable steps:
 *   type: "init" | "fill" | "done"
 *   { line, message, table: (number|null)[], index: number | null,
 *     sources: number[], writes }
 *
 * knapsack01 steps:
 *   type: "init" | "fill" | "traceback" | "done"
 *   { line, message, phase: "fill" | "traceback" | "done",
 *     table: (number|null)[][]   // (n+1) × (W+1), null = not filled yet
 *     cell: [i, w] | null, sources: [i, w][],
 *     decision: "too-heavy" | "skip" | "take" | null,
 *     chosen: number[]           // 0-based item indices picked so far in traceback
 *     filled: number }           // cells written so far
 *
 * lcs steps:
 *   type: "init" | "fill" | "traceback" | "done"
 *   { line, message, phase, table: (number|null)[][] (m+1) × (n+1),
 *     cell: [i, j] | null, sources: [i, j][], match: boolean | null,
 *     path: [i, j][]   // traceback cells visited so far
 *     sequence: string // LCS characters recovered so far (in final order)
 *     filled: number }
 */

export const DP_LIMITS = {
    fibonacci: { min: 0, max: 20 },
    knapsack: { maxItems: 6, maxCapacity: 15, maxWeight: 15, maxValue: 99 },
    lcs: { maxLength: 8 },
};

function fail(error) {
    return { ok: false, error, value: null, steps: [] };
}

function isWhole(x) {
    return typeof x === "number" && Number.isInteger(x);
}

function checkN(n) {
    const { min, max } = DP_LIMITS.fibonacci;
    if (!isWhole(n)) return `n must be a whole number from ${min} to ${max}.`;
    if (n < min || n > max) return `n must be from ${min} to ${max} (got ${n}).`;
    return null;
}

function copy2d(t) {
    return t.map(row => row.slice());
}

/* ---------------- Fibonacci, top-down with memo ---------------- */

/**
 * Memoized Fibonacci (top-down DP). n must be 0 to 20.
 * Makes 2n − 1 calls for n ≥ 1: each value is computed once, later calls hit the memo.
 */
export function fibonacciMemo(n) {
    const err = checkN(n);
    if (err) return fail(err);

    const memo = new Array(n + 1).fill(null);
    const stack = [];
    const steps = [];
    const counters = { calls: 0, hits: 0, computes: 0 };
    let nextId = 0;

    const record = (type, line, message, extra = {}) => {
        const top = stack.at(-1);
        steps.push({
            type,
            line,
            message,
            memo: memo.slice(),
            callStack: stack.slice().reverse().map(f => ({ ...f })),
            activeId: top ? top.id : null,
            depth: stack.length,
            ...counters,
            ...extra,
        });
    };

    const leave = (frame, value, line, message) => {
        if (stack.pop() !== frame) throw new Error("Call stack out of order");
        record("return", line, message, { frameId: frame.id, returned: { id: frame.id, value }, index: frame.arg });
    };

    const fib = (k, callLine) => {
        const caller = stack.at(-1);
        const frame = { id: nextId++, parentId: caller ? caller.id : null, label: `fib(${k})`, arg: k };
        stack.push(frame);
        counters.calls++;
        record("call", callLine, caller
            ? `${caller.label} calls fib(${k}).`
            : `Call fib(${k}). The memo starts empty.`,
        { frameId: frame.id, index: k });

        const to = caller ? ` to ${caller.label}` : "";
        if (memo[k] !== null) {
            counters.hits++;
            const v = memo[k];
            record("cache-hit", 2, `memo[${k}] already holds ${v}: cache hit, no recomputation needed.`, { frameId: frame.id, index: k });
            leave(frame, v, 2, `fib(${k}) returns the remembered ${v}${to}.`);
            return v;
        }
        if (k < 2) {
            memo[k] = k;
            counters.computes++;
            record("base-case", 3, `memo[${k}] is empty and ${k} < 2: base case, store memo[${k}] = ${k}.`, { frameId: frame.id, index: k });
            leave(frame, k, 3, `fib(${k}) returns ${k}${to}.`);
            return k;
        }
        const a = fib(k - 1, 4);
        const b = fib(k - 2, 4);
        memo[k] = a + b;
        counters.computes++;
        record("store", 4, `memo[${k}] ← fib(${k - 1}) + fib(${k - 2}) = ${a} + ${b} = ${a + b}. It is now remembered.`, { frameId: frame.id, index: k });
        leave(frame, memo[k], 5, `fib(${k}) returns ${memo[k]}${to}.`);
        return memo[k];
    };

    const value = fib(n, 1);
    record("done", 5, `Done: fib(${n}) = ${value} using ${counters.calls} call${counters.calls === 1 ? "" : "s"}: ${counters.computes} computed once and ${counters.hits} answered from the memo.`);
    return { ok: true, value, steps };
}

/* ---------------- Fibonacci, bottom-up table ---------------- */

/** Bottom-up Fibonacci table dp[0..n]. n must be 0 to 20. */
export function fibonacciTable(n) {
    const err = checkN(n);
    if (err) return fail(err);

    const table = new Array(n + 1).fill(null);
    const steps = [];
    let writes = 0;
    const record = (type, line, message, index, sources) => {
        steps.push({ type, line, message, table: table.slice(), index, sources, writes });
    };

    table[0] = 0;
    writes++;
    record("init", 1, "Base case: dp[0] = 0.", 0, []);
    if (n >= 1) {
        table[1] = 1;
        writes++;
        record("init", 2, "Base case: dp[1] = 1.", 1, []);
    }
    for (let i = 2; i <= n; i++) {
        const a = table[i - 1];
        const b = table[i - 2];
        table[i] = a + b;
        writes++;
        record("fill", 4, `dp[${i}] = dp[${i - 1}] + dp[${i - 2}] = ${a} + ${b} = ${a + b}.`, i, [i - 1, i - 2]);
    }
    record("done", 5, `Done: fib(${n}) = dp[${n}] = ${table[n]}, after filling ${writes} cell${writes === 1 ? "" : "s"} left to right with no recursion.`, n, []);
    return { ok: true, value: table[n], steps };
}

/* ---------------- 0/1 knapsack ---------------- */

function validateKnapsack(weights, values, capacity) {
    const L = DP_LIMITS.knapsack;
    if (!Array.isArray(weights) || !Array.isArray(values)) return "Weights and values must be lists of whole numbers.";
    if (weights.length === 0) return "Add at least one item.";
    if (weights.length !== values.length) return `Weights (${weights.length}) and values (${values.length}) must have the same number of items.`;
    if (weights.length > L.maxItems) return `Use at most ${L.maxItems} items (got ${weights.length}).`;
    for (let i = 0; i < weights.length; i++) {
        const w = weights[i];
        const v = values[i];
        if (!isWhole(w) || w < 1 || w > L.maxWeight) return `Item ${i + 1}: weight must be a whole number from 1 to ${L.maxWeight}.`;
        if (!isWhole(v) || v < 1 || v > L.maxValue) return `Item ${i + 1}: value must be a whole number from 1 to ${L.maxValue}.`;
    }
    if (!isWhole(capacity) || capacity < 1 || capacity > L.maxCapacity) return `Capacity must be a whole number from 1 to ${L.maxCapacity}.`;
    return null;
}

/**
 * 0/1 knapsack, bottom-up table K[i][w] = best value using items 1..i with capacity w.
 * value = { best, items (0-based indices, ascending), totalWeight }
 */
export function knapsack01(weights, values, capacity) {
    const err = validateKnapsack(weights, values, capacity);
    if (err) return fail(err);
    const wt = weights.slice();
    const val = values.slice();
    const n = wt.length;
    const W = capacity;

    const K = Array.from({ length: n + 1 }, () => new Array(W + 1).fill(null));
    const steps = [];
    const chosen = [];
    let filled = 0;
    const record = (type, line, message, extra) => {
        steps.push({
            type, line, message,
            phase: type === "traceback" ? "traceback" : type === "done" ? "done" : "fill",
            table: copy2d(K),
            cell: null, sources: [], decision: null,
            chosen: chosen.slice().sort((a, b) => a - b),
            filled,
            ...extra,
        });
    };

    for (let w = 0; w <= W; w++) { K[0][w] = 0; filled++; }
    record("init", 1, `Row 0 means "no items yet", so K[0][w] = 0 for every capacity 0..${W}.`, {});

    for (let i = 1; i <= n; i++) {
        const iw = wt[i - 1];
        const iv = val[i - 1];
        for (let w = 0; w <= W; w++) {
            const skip = K[i - 1][w];
            if (iw > w) {
                K[i][w] = skip;
                filled++;
                record("fill", 4, `Item ${i} (weight ${iw}) does not fit in capacity ${w}, so K[${i}][${w}] = K[${i - 1}][${w}] = ${skip}.`, {
                    cell: [i, w], sources: [[i - 1, w]], decision: "too-heavy",
                });
            } else {
                const rest = K[i - 1][w - iw];
                const take = iv + rest;
                const better = take > skip;
                K[i][w] = better ? take : skip;
                filled++;
                const verdict = better
                    ? `Taking is better, so K[${i}][${w}] = ${take}`
                    : take === skip
                        ? `Both give ${skip}, so keep skipping: K[${i}][${w}] = ${skip}`
                        : `Skipping is better, so K[${i}][${w}] = ${skip}`;
                record("fill", 5, `Item ${i} (weight ${iw}, value ${iv}) fits in capacity ${w}. Skip it: K[${i - 1}][${w}] = ${skip}. Take it: ${iv} + K[${i - 1}][${w - iw}] = ${iv} + ${rest} = ${take}. ${verdict}.`, {
                    cell: [i, w], sources: [[i - 1, w], [i - 1, w - iw]], decision: better ? "take" : "skip",
                });
            }
        }
    }

    let w = W;
    for (let i = n; i >= 1; i--) {
        const here = K[i][w];
        const above = K[i - 1][w];
        if (here !== above) {
            const iw = wt[i - 1];
            chosen.push(i - 1);
            const message = `K[${i}][${w}] = ${here} differs from K[${i - 1}][${w}] = ${above}, so item ${i} was taken. Remaining capacity ${w} − ${iw} = ${w - iw}.`;
            const cell = [i, w];
            w -= iw;
            record("traceback", 7, message, { cell, sources: [[i - 1, w]], decision: "take" });
        } else {
            record("traceback", 7, `K[${i}][${w}] = K[${i - 1}][${w}] = ${here}, so item ${i} was not taken.`, {
                cell: [i, w], sources: [[i - 1, w]], decision: "skip",
            });
        }
    }

    const items = chosen.slice().sort((a, b) => a - b);
    const totalWeight = items.reduce((s, k) => s + wt[k], 0);
    const best = K[n][W];
    const list = items.length ? `items ${items.map(k => k + 1).join(", ")}` : "no items";
    record("done", 8, `Done: the best value is K[${n}][${W}] = ${best}, using ${list} (total weight ${totalWeight} of ${W}).`, { cell: [n, W] });
    return { ok: true, value: { best, items, totalWeight }, steps };
}

/* ---------------- longest common subsequence ---------------- */

function validateLcsString(s, label) {
    const max = DP_LIMITS.lcs.maxLength;
    if (typeof s !== "string") return `${label} must be text.`;
    if (s.length > max) return `${label} must be at most ${max} letters (got ${s.length}).`;
    if (!/^[a-z]*$/.test(s)) return `${label} may only use lowercase letters a to z.`;
    return null;
}

/**
 * Longest common subsequence of two lowercase strings (each 0 to 8 letters).
 * value = { length, sequence }
 */
export function lcs(a, b) {
    const err = validateLcsString(a, "First string") || validateLcsString(b, "Second string");
    if (err) return fail(err);
    const m = a.length;
    const n = b.length;
    const L = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(null));
    const steps = [];
    const path = [];
    let seq = "";
    let filled = 0;
    const record = (type, line, message, extra) => {
        steps.push({
            type, line, message,
            phase: type === "traceback" ? "traceback" : type === "done" ? "done" : "fill",
            table: copy2d(L),
            cell: null, sources: [], match: null,
            path: path.map(p => p.slice()),
            sequence: seq,
            filled,
            ...extra,
        });
    };

    for (let i = 0; i <= m; i++) { L[i][0] = 0; filled++; }
    for (let j = 1; j <= n; j++) { L[0][j] = 0; filled++; }
    record("init", 1, "An empty prefix has nothing in common with anything, so row 0 and column 0 are all 0.", {});

    for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {
            const ca = a[i - 1];
            const cb = b[j - 1];
            if (ca === cb) {
                const diag = L[i - 1][j - 1];
                L[i][j] = diag + 1;
                filled++;
                record("fill", 4, `a[${i}] = '${ca}' matches b[${j}] = '${cb}', so L[${i}][${j}] = L[${i - 1}][${j - 1}] + 1 = ${diag} + 1 = ${diag + 1}.`, {
                    cell: [i, j], sources: [[i - 1, j - 1]], match: true,
                });
            } else {
                const up = L[i - 1][j];
                const left = L[i][j - 1];
                L[i][j] = Math.max(up, left);
                filled++;
                record("fill", 5, `a[${i}] = '${ca}' ≠ b[${j}] = '${cb}', so L[${i}][${j}] = max(L[${i - 1}][${j}], L[${i}][${j - 1}]) = max(${up}, ${left}) = ${Math.max(up, left)}.`, {
                    cell: [i, j], sources: [[i - 1, j], [i, j - 1]], match: false,
                });
            }
        }
    }

    let i = m;
    let j = n;
    while (i > 0 && j > 0) {
        const cell = [i, j];
        path.push(cell);
        if (a[i - 1] === b[j - 1]) {
            const ch = a[i - 1];
            seq = ch + seq;
            const message = `a[${i}] = b[${j}] = '${ch}', so '${ch}' is part of the LCS. Move diagonally to L[${i - 1}][${j - 1}]. LCS so far: "${seq}".`;
            i--; j--;
            record("traceback", 7, message, { cell, sources: [[i, j]], match: true });
        } else if (L[i - 1][j] >= L[i][j - 1]) {
            const message = `a[${i}] ≠ b[${j}] and L[${i - 1}][${j}] = ${L[i - 1][j]} ≥ L[${i}][${j - 1}] = ${L[i][j - 1]}, so move up to L[${i - 1}][${j}].`;
            i--;
            record("traceback", 8, message, { cell, sources: [[i, j]], match: false });
        } else {
            const message = `a[${i}] ≠ b[${j}] and L[${i}][${j - 1}] = ${L[i][j - 1]} > L[${i - 1}][${j}] = ${L[i - 1][j]}, so move left to L[${i}][${j - 1}].`;
            j--;
            record("traceback", 9, message, { cell, sources: [[i, j]], match: false });
        }
    }

    const length = L[m][n];
    const shown = (s) => (s === "" ? "(empty)" : `"${s}"`);
    record("done", 10, length === 0
        ? `Done: ${shown(a)} and ${shown(b)} share no letters in order, so the LCS is empty (length 0).`
        : `Done: the LCS of "${a}" and "${b}" is "${seq}" with length L[${m}][${n}] = ${length}.`,
    { cell: [m, n] });
    return { ok: true, value: { length, sequence: seq }, steps };
}

export const DP_INFO = {
    fibonacciMemo: {
        name: "Fibonacci (memoized, top-down)",
        run: fibonacciMemo,
        limits: DP_LIMITS.fibonacci,
        pseudocode: [
            "function fib(n)",
            "    if memo[n] is set: return memo[n]     (cache hit)",
            "    if n < 2: memo[n] ← n; return n       (base case)",
            "    memo[n] ← fib(n − 1) + fib(n − 2)",
            "    return memo[n]",
        ],
        stepTypes: ["call", "cache-hit", "base-case", "store", "return", "done"],
        complexity: { best: "O(n)", average: "O(n)", worst: "O(n)", space: "O(n) memo + O(n) call stack", calls: "2n − 1 calls for n ≥ 1" },
        summary: "Same recursion as the naive version, but every answer is written into a memo. A repeated subproblem becomes a single lookup, so the exponential call tree collapses to a line.",
    },
    fibonacciTable: {
        name: "Fibonacci (bottom-up table)",
        run: fibonacciTable,
        limits: DP_LIMITS.fibonacci,
        pseudocode: [
            "dp[0] ← 0",
            "dp[1] ← 1                            (if n ≥ 1)",
            "for i ← 2 to n",
            "    dp[i] ← dp[i − 1] + dp[i − 2]",
            "return dp[n]",
        ],
        stepTypes: ["init", "fill", "done"],
        complexity: { best: "O(n)", average: "O(n)", worst: "O(n)", space: "O(n) table (O(1) if only the last two are kept)" },
        summary: "Solve the smallest subproblems first and build up: every cell depends only on cells already filled, so no recursion is needed.",
    },
    knapsack01: {
        name: "0/1 Knapsack",
        run: knapsack01,
        limits: DP_LIMITS.knapsack,
        pseudocode: [
            "for w ← 0 to W: K[0][w] ← 0",
            "for i ← 1 to n",
            "    for w ← 0 to W",
            "        if wt[i] > w: K[i][w] ← K[i−1][w]            (too heavy)",
            "        else: K[i][w] ← max(K[i−1][w], val[i] + K[i−1][w − wt[i]])",
            "w ← W",
            "for i ← n down to 1: if K[i][w] ≠ K[i−1][w]: take item i; w ← w − wt[i]",
            "return K[n][W]",
        ],
        stepTypes: ["init", "fill", "traceback", "done"],
        complexity: { best: "O(nW)", average: "O(nW)", worst: "O(nW)", space: "O(nW) table", note: "Pseudo-polynomial: W is a number, not an input size." },
        summary: "Each cell answers: what is the best value using only the first i items with capacity w? Either skip item i, or take it and add its value to the best answer for the capacity that is left. Walking back up the table recovers which items were taken.",
    },
    lcs: {
        name: "Longest Common Subsequence",
        run: lcs,
        limits: DP_LIMITS.lcs,
        pseudocode: [
            "L[i][0] ← 0 and L[0][j] ← 0 for all i, j",
            "for i ← 1 to m",
            "    for j ← 1 to n",
            "        if a[i] = b[j]: L[i][j] ← L[i−1][j−1] + 1",
            "        else: L[i][j] ← max(L[i−1][j], L[i][j−1])",
            "i ← m;  j ← n;  while i > 0 and j > 0",
            "    if a[i] = b[j]: add a[i] to the LCS; i ← i − 1; j ← j − 1",
            "    else if L[i−1][j] ≥ L[i][j−1]: i ← i − 1",
            "    else: j ← j − 1",
            "return the LCS (length L[m][n])",
        ],
        stepTypes: ["init", "fill", "traceback", "done"],
        complexity: { best: "O(mn)", average: "O(mn)", worst: "O(mn)", space: "O(mn) table" },
        summary: "L[i][j] is the LCS length of the first i letters of a and the first j letters of b. A match extends the diagonal answer by one; otherwise keep the better of dropping a letter from either string.",
    },
};
