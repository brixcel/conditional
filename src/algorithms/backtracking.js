/**
 * Backtracking demos that record real execution steps.
 *
 * Both searches really recurse and undo their choices. A snapshot is recorded
 * after every placement, conflict, prune, undo and solution.
 *
 * Every public function returns
 *   { ok: true, value, steps }                   on success
 *   { ok: false, error, value: null, steps: [] } on invalid input
 *
 * nQueens steps (rows and columns are 0-based in data, 1-based in messages):
 *   type: "start" | "place" | "conflict" | "backtrack" | "dead-end" | "solution" | "done"
 *   { line, message,
 *     n, queens: (number|null)[]     // queens[row] = column, null = empty row
 *     cell: { row, col } | null      // square being tried / placed / removed
 *     attacker: { row, col, kind: "column" | "diagonal" } | null   // conflict only
 *     depth: number                  // current row = recursion depth
 *     placements, conflicts, backtracks }
 *
 * subsetSum steps:
 *   type: "start" | "include" | "exclude" | "found" | "prune" | "dead-end" | "backtrack" | "done"
 *   { line, message,
 *     tree: { id, parentId, index, sum, decision: "include" | "exclude" | null,
 *             item: number | null, status }[]
 *         // index = how many numbers (in `order`) are decided; status: "active" | "found" | "pruned" | "dead-end" | "failed"
 *     nodeId: number | null, chosen: number[] (0-based ORIGINAL indices on the current path),
 *     order: number[]  // original indices in the order they are decided (largest value first)
 *     sum: number, index: number, depth: number, nodes: number, prunes: number }
 */

export const BACKTRACKING_LIMITS = {
    nQueens: { min: 4, max: 6 },
    subsetSum: { maxItems: 8, maxItem: 50, minTarget: 1, maxTarget: 50 },
};

function fail(error) {
    return { ok: false, error, value: null, steps: [] };
}

function isWhole(x) {
    return typeof x === "number" && Number.isInteger(x);
}

/* ---------------- N-Queens ---------------- */

/** First queen above `row` that attacks (row, col), checking rows top to bottom. */
function findAttacker(queens, row, col) {
    for (let r = 0; r < row; r++) {
        const c = queens[r];
        if (c === col) return { row: r, col: c, kind: "column" };
        if (Math.abs(c - col) === row - r) return { row: r, col: c, kind: "diagonal" };
    }
    return null;
}

const sq = (row, col) => `(row ${row + 1}, col ${col + 1})`;

/**
 * N-Queens for n = 4..6: places one queen per row, left to right, and stops at the first solution.
 * value = queens: number[] with queens[row] = column (0-based).
 */
export function nQueens(n) {
    const { min, max } = BACKTRACKING_LIMITS.nQueens;
    if (!isWhole(n)) return fail(`n must be a whole number from ${min} to ${max}.`);
    if (n < min || n > max) return fail(`n must be from ${min} to ${max} (got ${n}).`);

    const queens = new Array(n).fill(null);
    const steps = [];
    const c = { placements: 0, conflicts: 0, backtracks: 0 };
    const record = (type, line, message, depth, cell = null, attacker = null) => {
        steps.push({ type, line, message, n, queens: queens.slice(), cell, attacker, depth, ...c });
    };

    record("start", 1, `Place ${n} queens on a ${n} × ${n} board so that no two share a row, column or diagonal. Start with row 1.`, 0);

    const solve = (row) => {
        if (row === n) {
            record("solution", 2, `All ${n} rows have a queen and none attack each other: solution found.`, row);
            return true;
        }
        for (let col = 0; col < n; col++) {
            const attacker = findAttacker(queens, row, col);
            if (attacker) {
                c.conflicts++;
                const how = attacker.kind === "column" ? "same column" : "same diagonal";
                record("conflict", 4, `${sq(row, col)} is attacked by the queen at ${sq(attacker.row, attacker.col)} (${how}). Try the next column.`, row, { row, col }, attacker);
                continue;
            }
            queens[row] = col;
            c.placements++;
            const next = row + 1 === n ? "every row now has a queen" : `move on to row ${row + 2}`;
            record("place", 5, `${sq(row, col)} is safe, so place a queen there and ${next}.`, row, { row, col });
            if (solve(row + 1)) return true;
            queens[row] = null;
            c.backtracks++;
            record("backtrack", 7, `Nothing works below ${sq(row, col)}, so remove that queen (backtrack) and try the next column in row ${row + 1}.`, row, { row, col });
        }
        record("dead-end", 8, row === 0
            ? `No safe column is left in row 1: there is no solution.`
            : `No safe column is left in row ${row + 1}: return to row ${row} and move its queen.`, row);
        return false;
    };

    solve(0);
    record("done", 2, `Done: queens at ${queens.map((col, row) => sq(row, col)).join(", ")} after ${c.placements} placements, ${c.conflicts} conflicts and ${c.backtracks} backtracks.`, n);
    return { ok: true, value: queens.slice(), steps };
}

/* ---------------- subset sum ---------------- */

function validateSubset(nums, target) {
    const L = BACKTRACKING_LIMITS.subsetSum;
    if (!Array.isArray(nums) || nums.length === 0) return "Enter at least one number.";
    if (nums.length > L.maxItems) return `Use at most ${L.maxItems} numbers (got ${nums.length}).`;
    for (const x of nums) {
        if (!isWhole(x) || x < 1 || x > L.maxItem) return `Each number must be a whole number from 1 to ${L.maxItem}.`;
    }
    if (!isWhole(target) || target < L.minTarget || target > L.maxTarget) return `Target must be a whole number from ${L.minTarget} to ${L.maxTarget}.`;
    return null;
}

/**
 * Subset sum by include/exclude backtracking. Stops at the first subset found.
 * Prunes a branch as soon as its sum passes the target, and gives up on a branch
 * when even all remaining numbers cannot reach the target.
 * value = { found, subset: 0-based indices (ascending), values: the chosen numbers }
 */
export function subsetSum(nums, target) {
    const err = validateSubset(nums, target);
    if (err) return fail(err);
    // Try the largest numbers first: overshoots show up near the root, so whole
    // branches are pruned early. This keeps the worst case for 8 numbers near 340 steps.
    const order = nums.map((_, k) => k).sort((x, y) => nums[y] - nums[x] || x - y);
    const a = order.map(k => nums[k]);
    const n = a.length;
    const suffix = new Array(n + 1).fill(0);
    for (let i = n - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + a[i];

    const nodes = [];
    const steps = [];
    const chosen = [];
    let prunes = 0;
    const record = (type, line, message, node) => {
        steps.push({
            type, line, message,
            tree: nodes.map(x => ({ ...x })),
            nodeId: node ? node.id : null,
            chosen: chosen.map(k => order[k]),
            sum: node ? node.sum : 0,
            index: node ? node.index : 0,
            depth: node ? node.index : 0,
            nodes: nodes.length,
            prunes,
            order: order.slice(),
        });
    };
    const addNode = (parent, index, sum, decision, item) => {
        const node = { id: nodes.length, parentId: parent ? parent.id : null, index, sum, decision, item, status: "active" };
        nodes.push(node);
        return node;
    };
    const picked = () => (chosen.length ? `{${chosen.map(k => a[k]).join(", ")}}` : "{}");

    const search = (node) => {
        const { index: i, sum } = node;
        if (sum === target) {
            node.status = "found";
            record("found", 2, `Sum ${sum} equals the target ${target}: ${picked()} works.`, node);
            return true;
        }
        if (sum > target) {
            node.status = "pruned";
            prunes++;
            record("prune", 3, `Sum ${sum} is over the target ${target}. Adding more positive numbers only makes it bigger, so prune this branch.`, node);
            return false;
        }
        if (i === n || sum + suffix[i] < target) {
            node.status = "dead-end";
            record("dead-end", 4, i === n
                ? `No numbers are left and the sum ${sum} is not ${target}: dead end.`
                : `Even adding all remaining numbers gives ${sum} + ${suffix[i]} = ${sum + suffix[i]} < ${target}: dead end.`, node);
            return false;
        }

        const x = a[i];
        chosen.push(i);
        const inc = addNode(node, i + 1, sum + x, "include", x);
        record("include", 5, `Include ${x} (number ${order[i] + 1}): sum ${sum} + ${x} = ${sum + x}. Chosen so far: ${picked()}.`, inc);
        if (search(inc)) return true;
        chosen.pop();
        record("backtrack", 5, `Including ${x} did not lead to ${target}. Undo it and try leaving ${x} out.`, node);

        const exc = addNode(node, i + 1, sum, "exclude", x);
        record("exclude", 6, `Exclude ${x} (number ${order[i] + 1}): the sum stays ${sum}.`, exc);
        if (search(exc)) return true;
        node.status = "failed";
        return false;
    };

    const root = addNode(null, 0, 0, null, null);
    record("start", 1, `Search for a subset of [${nums.join(", ")}] that adds up to ${target}. Numbers are tried largest first (${a.join(", ")}): include each one, and if that fails, exclude it.`, root);
    const found = search(root);
    const subset = found ? chosen.map(k => order[k]).sort((x, y) => x - y) : [];
    const values = subset.map(k => nums[k]);
    record("done", found ? 2 : 6, found
        ? `Done: ${values.join(" + ")} = ${target}. Explored ${nodes.length} nodes and pruned ${prunes} branch${prunes === 1 ? "" : "es"}.`
        : `Done: no subset of [${nums.join(", ")}] adds up to ${target}. Explored ${nodes.length} nodes and pruned ${prunes} branch${prunes === 1 ? "" : "es"}.`,
    found ? nodes.find(x => x.status === "found") : root);
    return { ok: true, value: { found, subset, values }, steps };
}

export const BACKTRACKING_INFO = {
    nQueens: {
        name: "N-Queens",
        run: nQueens,
        limits: BACKTRACKING_LIMITS.nQueens,
        pseudocode: [
            "function solve(row)",
            "    if row = n: solution found; return true",
            "    for col ← 1 to n",
            "        if a queen above attacks (row, col): conflict, try next col",
            "        place a queen at (row, col)",
            "        if solve(row + 1): return true",
            "        remove the queen from (row, col)     (backtrack)",
            "    return false                             (dead end)",
        ],
        stepTypes: ["start", "place", "conflict", "backtrack", "dead-end", "solution", "done"],
        complexity: { best: "O(n²)", average: "far below O(n!)", worst: "O(n!)", space: "O(n) board + O(n) call stack", note: "Each safety check scans up to n − 1 queens." },
        summary: "Place queens one row at a time. As soon as a square is attacked, skip it; when a row has no safe square, undo the previous choice and try its next column. Whole branches of the search are never visited.",
    },
    subsetSum: {
        name: "Subset Sum",
        run: subsetSum,
        limits: BACKTRACKING_LIMITS.subsetSum,
        pseudocode: [
            "function search(i, sum)        (numbers sorted largest first)",
            "    if sum = target: return true                     (found)",
            "    if sum > target: return false                    (prune)",
            "    if i = n or sum + (all remaining) < target: return false   (dead end)",
            "    if search(i + 1, sum + nums[i]): return true     (include nums[i])",
            "    return search(i + 1, sum)                        (exclude nums[i])",
        ],
        stepTypes: ["start", "include", "exclude", "found", "prune", "dead-end", "backtrack", "done"],
        complexity: { best: "O(1)", average: "O(2ⁿ) without pruning", worst: "O(2ⁿ)", space: "O(n) call stack" },
        summary: "Every number is either in the subset or not, which forms a binary decision tree. Backtracking walks that tree depth first and cuts off a branch as soon as it can no longer reach the target.",
    },
};
