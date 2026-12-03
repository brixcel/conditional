/**
 * Greedy demos that record real execution steps.
 *
 * Every public function returns
 *   { ok: true, value, steps }                   on success
 *   { ok: false, error, value: null, steps: [] } on invalid input
 *
 * coinChange steps:
 *   type: "start" | "consider" | "take" | "skip" | "stuck" | "done"
 *   { line, message,
 *     coins: number[]            // denominations, largest first
 *     coinIndex: number | null   // index into coins being tried
 *     remaining: number, taken: number[] (coins picked so far, in order),
 *     count: number              // coins taken so far
 *     done-step only: optimal: { count, coins } | null, greedyOptimal: boolean }
 *
 * activitySelection steps:
 *   type: "sort" | "init" | "consider" | "select" | "reject" | "done"
 *   { line, message,
 *     activities: { index, start, end, status }[]   // sorted by finish time;
 *         status: "pending" | "current" | "selected" | "rejected"
 *     current: number | null      // position in `activities`
 *     lastEnd: number | null      // finish time of the last selected activity
 *     selected: number[]          // original indices, selection order
 *     conflictWith?: number       // reject: original index of the overlapping selected activity }
 */

export const GREEDY_LIMITS = {
    coins: { maxKinds: 6, maxCoin: 99, maxAmount: 99 },
    activities: { maxCount: 10, minTime: 0, maxTime: 99 },
};

function fail(error) {
    return { ok: false, error, value: null, steps: [] };
}

function isWhole(x) {
    return typeof x === "number" && Number.isInteger(x);
}

/* ---------------- coin change ---------------- */

function validateCoins(coins, amount) {
    const L = GREEDY_LIMITS.coins;
    if (!Array.isArray(coins) || coins.length === 0) return "Enter at least one coin value.";
    if (coins.length > L.maxKinds) return `Use at most ${L.maxKinds} coin values (got ${coins.length}).`;
    for (const c of coins) {
        if (!isWhole(c) || c < 1 || c > L.maxCoin) return `Each coin must be a whole number from 1 to ${L.maxCoin}.`;
    }
    if (new Set(coins).size !== coins.length) return "Coin values must all be different.";
    if (!isWhole(amount) || amount < 0 || amount > L.maxAmount) return `Amount must be a whole number from 0 to ${L.maxAmount}.`;
    return null;
}

/** Fewest coins for `amount` by DP over all amounts 0..amount; null if impossible. */
function optimalChange(coins, amount) {
    const best = new Array(amount + 1).fill(null);
    const via = new Array(amount + 1).fill(null);
    best[0] = 0;
    for (let a = 1; a <= amount; a++) {
        for (const c of coins) {
            if (c <= a && best[a - c] !== null && (best[a] === null || best[a - c] + 1 < best[a])) {
                best[a] = best[a - c] + 1;
                via[a] = c;
            }
        }
    }
    if (best[amount] === null) return null;
    const used = [];
    for (let a = amount; a > 0; a -= via[a]) used.push(via[a]);
    used.sort((x, y) => y - x);
    return { count: best[amount], coins: used };
}

/** "25 + 25 + 10 + 1 + 1 + 1" is written as "25 × 2 + 10 + 1 × 3". */
function sumText(list) {
    if (list.length === 0) return "no coins";
    const parts = [];
    for (let i = 0; i < list.length;) {
        let j = i;
        while (j < list.length && list[j] === list[i]) j++;
        parts.push(j - i > 1 ? `${list[i]} × ${j - i}` : `${list[i]}`);
        i = j;
    }
    return parts.join(" + ");
}

/**
 * Greedy coin change: repeatedly take the largest coin that fits.
 * The final step compares against the true optimum and says whether greedy was optimal.
 * value = { coins, count, success, remaining, optimal: { count, coins } | null, greedyOptimal }
 */
export function coinChange(coins, amount) {
    const err = validateCoins(coins, amount);
    if (err) return fail(err);
    const sorted = coins.slice().sort((x, y) => y - x);
    const steps = [];
    const taken = [];
    let remaining = amount;
    const record = (type, line, message, coinIndex, extra = {}) => {
        steps.push({ type, line, message, coins: sorted.slice(), coinIndex, remaining, taken: taken.slice(), count: taken.length, ...extra });
    };

    record("start", 1, `Sort the coins from largest to smallest: [${sorted.join(", ")}]. Amount to make: ${amount}.`, null);

    for (let k = 0; k < sorted.length && remaining > 0; k++) {
        const c = sorted[k];
        record("consider", 2, `Try coin ${c} with ${remaining} still to make.`, k);
        while (c <= remaining) {
            const message = `${c} ≤ ${remaining}, so take a ${c}. Remaining: ${remaining} − ${c} = ${remaining - c}.`;
            taken.push(c);
            remaining -= c;
            record("take", 4, message, k);
        }
        if (remaining > 0) {
            record("skip", 3, `${c} > ${remaining}, so no more ${c}s fit. Move to the next smaller coin.`, k);
        }
    }

    const success = remaining === 0;
    if (!success) {
        record("stuck", 5, `No coin fits the remaining ${remaining}: greedy cannot make exactly ${amount}.`, null);
    }

    const optimal = optimalChange(sorted, amount);
    let greedyOptimal;
    let verdict;
    if (optimal === null) {
        greedyOptimal = !success;
        verdict = `No combination of these coins makes ${amount}, so greedy did as well as possible.`;
    } else if (success && taken.length === optimal.count) {
        greedyOptimal = true;
        verdict = `Greedy is optimal here: ${amount} = ${sumText(taken)} uses ${taken.length} coin${taken.length === 1 ? "" : "s"}, the fewest possible.`;
    } else if (success) {
        greedyOptimal = false;
        verdict = `Greedy is NOT optimal here: it used ${taken.length} coins (${sumText(taken)}), but ${amount} = ${sumText(optimal.coins)} needs only ${optimal.count}. Taking the largest coin first is not always safe.`;
    } else {
        greedyOptimal = false;
        verdict = `Greedy is NOT optimal here: it got stuck with ${remaining} left, but ${amount} = ${sumText(optimal.coins)} works with ${optimal.count} coin${optimal.count === 1 ? "" : "s"}.`;
    }
    record("done", 6, verdict, null, { optimal, greedyOptimal });

    return {
        ok: true,
        value: { coins: taken.slice(), count: taken.length, success, remaining, optimal, greedyOptimal },
        steps,
    };
}

/* ---------------- activity selection ---------------- */

function validateIntervals(intervals) {
    const L = GREEDY_LIMITS.activities;
    if (!Array.isArray(intervals) || intervals.length === 0) return "Enter at least one activity.";
    if (intervals.length > L.maxCount) return `Use at most ${L.maxCount} activities (got ${intervals.length}).`;
    for (let i = 0; i < intervals.length; i++) {
        const iv = intervals[i];
        if (!Array.isArray(iv) || iv.length !== 2) return `Activity ${i + 1} must be a pair [start, end].`;
        const [s, e] = iv;
        if (!isWhole(s) || !isWhole(e) || s < L.minTime || e > L.maxTime) {
            return `Activity ${i + 1}: start and end must be whole numbers from ${L.minTime} to ${L.maxTime}.`;
        }
        if (s >= e) return `Activity ${i + 1}: start (${s}) must be before end (${e}).`;
    }
    return null;
}

/**
 * Greedy activity selection on half-open intervals [start, end):
 * sort by finish time, then keep every activity that starts at or after the last kept finish.
 * value = { selected: original indices in selection order, count }
 */
export function activitySelection(intervals) {
    const err = validateIntervals(intervals);
    if (err) return fail(err);
    const acts = intervals
        .map(([start, end], index) => ({ index, start, end, status: "pending" }))
        .sort((x, y) => x.end - y.end || x.start - y.start || x.index - y.index);
    const steps = [];
    const selected = [];
    let lastEnd = null;
    let lastIndex = null;
    const record = (type, line, message, current, extra = {}) => {
        steps.push({ type, line, message, activities: acts.map(a => ({ ...a })), current, lastEnd, selected: selected.slice(), ...extra });
    };
    const name = (a) => `activity ${a.index + 1} [${a.start}, ${a.end})`;

    record("sort", 1, `Sort by finish time: ${acts.map(a => `#${a.index + 1} [${a.start}, ${a.end})`).join(", ")}. Finishing early leaves the most room for the rest.`, null);
    record("init", 2, "Nothing is selected yet, so the first activity in finish order is always compatible.", null);

    for (let p = 0; p < acts.length; p++) {
        const a = acts[p];
        a.status = "current";
        record("consider", 3, lastEnd === null
            ? `Consider ${name(a)}.`
            : `Consider ${name(a)}. The last selected activity finishes at ${lastEnd}.`, p);
        if (lastEnd === null || a.start >= lastEnd) {
            const message = lastEnd === null
                ? `Select ${name(a)}: it finishes earliest of all.`
                : `${a.start} ≥ ${lastEnd}: ${name(a)} starts after the last one finishes, so select it.`;
            a.status = "selected";
            selected.push(a.index);
            lastEnd = a.end;
            lastIndex = a.index;
            record("select", 4, message, p);
        } else {
            a.status = "rejected";
            record("reject", 5, `${a.start} < ${lastEnd}: ${name(a)} overlaps activity ${lastIndex + 1}, so skip it.`, p, { conflictWith: lastIndex });
        }
    }

    record("done", 6, `Done: selected ${selected.length} activit${selected.length === 1 ? "y" : "ies"} (${selected.map(i => `#${i + 1}`).join(", ")}), the most that fit without overlapping.`, null);
    return { ok: true, value: { selected: selected.slice(), count: selected.length }, steps };
}

export const GREEDY_INFO = {
    coinChange: {
        name: "Coin Change (greedy)",
        run: coinChange,
        limits: GREEDY_LIMITS.coins,
        pseudocode: [
            "sort coins from largest to smallest",
            "for each coin c, while remaining > 0",
            "    while c ≤ remaining",
            "        take c;  remaining ← remaining − c",
            "if remaining > 0: greedy is stuck",
            "compare with the optimal answer (DP over all amounts)",
        ],
        stepTypes: ["start", "consider", "take", "skip", "stuck", "done"],
        complexity: {
            best: "O(k log k)",
            average: "O(k log k + amount / smallest coin)",
            worst: "O(k log k + amount)",
            space: "O(k)",
            note: "k = number of coin values. The optimality check is an O(k · amount) DP.",
        },
        summary: "Always take the largest coin that still fits. This is optimal for coin systems like [1, 5, 10, 25] but not in general: with [1, 3, 4] and amount 6, greedy picks 4 + 1 + 1 while 3 + 3 is better.",
    },
    activitySelection: {
        name: "Activity Selection",
        run: activitySelection,
        limits: GREEDY_LIMITS.activities,
        pseudocode: [
            "sort activities by finish time",
            "lastEnd ← none",
            "for each activity [s, e) in finish order",
            "    if lastEnd is none or s ≥ lastEnd: select it; lastEnd ← e",
            "    else: skip it (it overlaps the last selected)",
            "return the selected activities",
        ],
        stepTypes: ["sort", "init", "consider", "select", "reject", "done"],
        complexity: { best: "O(n log n)", average: "O(n log n)", worst: "O(n log n)", space: "O(n)", note: "O(n) after sorting." },
        summary: "Picking the activity that finishes first is always safe: it leaves the most time for everything else. This greedy choice provably gives the largest possible set of non-overlapping activities.",
    },
};
