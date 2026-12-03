/**
 * Recursion demos that record real execution steps.
 *
 * Every function really recurses. A small call tracer pushes a frame when a
 * call starts and pops it when the call returns, and records a snapshot of the
 * call stack and the call tree at every call, base case, move and return.
 * Divide and conquer is demonstrated by merge sort and quick sort in
 * sorting.js; these demos focus on the call stack itself.
 *
 * Every public function returns
 *   { ok: true, value, steps }            on success
 *   { ok: false, error, value: null, steps: [] } on invalid input
 *
 * Common step shape:
 * {
 *   type: "call" | "base-case" | "return" | "move" | "done",
 *   line: number,              // 1-based line in RECURSION_INFO[key].pseudocode
 *   message: string,
 *   callStack: Frame[],        // frames top first (index 0 = running call)
 *   tree: TreeNode[],          // every call made so far, in call order
 *   activeId: number | null,   // id of the running call (top of stack)
 *   depth: number,             // callStack.length
 *   calls: number,             // running total of calls made
 *   maxDepth: number,          // deepest stack seen so far
 *   frameId?: number,          // call / base-case / return: the frame involved
 *   returned?: { id, value },  // return steps: which call returned what
 * }
 * Frame:    { id, parentId, label, arg, ...demo fields }
 * TreeNode: { id, parentId, label, arg, value: number | null, status: "active" | "returned" }
 *
 * towerOfHanoi steps also carry
 *   pegs: { A: number[], B: number[], C: number[] }   // disc sizes, bottom first
 *   moves: number                                     // running move count
 *   move?: { disc, from, to }                         // move steps only
 */

export const HANOI_PEGS = ["A", "B", "C"];

export const RECURSION_LIMITS = {
    factorial: { min: 0, max: 10 },
    fibonacciNaive: { min: 0, max: 8 },
    towerOfHanoi: { min: 1, max: 5 },
};

function fail(error) {
    return { ok: false, error, value: null, steps: [] };
}

function checkWhole(n, { min, max }, label) {
    if (typeof n !== "number" || !Number.isInteger(n)) {
        return `${label} must be a whole number from ${min} to ${max}.`;
    }
    if (n < min || n > max) {
        return `${label} must be from ${min} to ${max} (got ${n}).`;
    }
    return null;
}

function plural(count, word) {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
}

class CallTracer {
    constructor() {
        this.steps = [];
        this.stack = [];
        this.nodes = [];
        this.byId = new Map();
        this.calls = 0;
        this.maxDepth = 0;
        this.nextId = 0;
        this.extra = () => ({});
    }

    /** Start a call: push a frame and add a tree node. Returns the frame. */
    enter(label, arg, fields = {}) {
        const parent = this.stack.at(-1);
        const frame = { id: this.nextId++, parentId: parent ? parent.id : null, label, arg, ...fields };
        this.stack.push(frame);
        const node = { id: frame.id, parentId: frame.parentId, label, arg, value: null, status: "active" };
        this.nodes.push(node);
        this.byId.set(frame.id, node);
        this.calls++;
        this.maxDepth = Math.max(this.maxDepth, this.stack.length);
        return frame;
    }

    /** Finish the running call with `value`: pop its frame and mark its tree node. */
    leave(frame, value) {
        const top = this.stack.pop();
        if (top !== frame) throw new Error("Call stack out of order");
        const node = this.byId.get(frame.id);
        node.value = value;
        node.status = "returned";
    }

    record(type, line, message, extra = {}) {
        const top = this.stack.at(-1);
        this.steps.push({
            type,
            line,
            message,
            callStack: this.stack.slice().reverse().map(f => ({ ...f })),
            tree: this.nodes.map(n => ({ ...n })),
            activeId: top ? top.id : null,
            depth: this.stack.length,
            calls: this.calls,
            maxDepth: this.maxDepth,
            ...this.extra(),
            ...extra,
        });
    }
}

/* ---------------- factorial ---------------- */

function factorialCall(t, n, callLine) {
    const caller = t.stack.at(-1);
    const frame = t.enter(`fact(${n})`, n);
    t.record("call", callLine, caller
        ? `${caller.label} needs fact(${n}), so it calls fact(${n}) and waits. Stack depth is now ${t.stack.length}.`
        : `Call fact(${n}). This is the first frame on the call stack.`,
    { frameId: frame.id });

    if (n <= 1) {
        t.record("base-case", 2, `n = ${n} ≤ 1: this is the base case, so fact(${n}) = 1 with no further calls.`, { frameId: frame.id });
        t.leave(frame, 1);
        t.record("return", 2, caller
            ? `fact(${n}) returns 1 to ${caller.label} and its frame is popped off the stack.`
            : `fact(${n}) returns 1. That is the final answer.`,
        { frameId: frame.id, returned: { id: frame.id, value: 1 } });
        return 1;
    }

    const sub = factorialCall(t, n - 1, 3);
    const result = n * sub;
    t.leave(frame, result);
    t.record("return", 3, caller
        ? `fact(${n}) = ${n} × fact(${n - 1}) = ${n} × ${sub} = ${result}. It returns ${result} to ${caller.label}.`
        : `fact(${n}) = ${n} × fact(${n - 1}) = ${n} × ${sub} = ${result}. That is the final answer.`,
    { frameId: frame.id, returned: { id: frame.id, value: result } });
    return result;
}

/**
 * Recursive factorial. n must be a whole number from 0 to 10.
 * @returns {{ ok: boolean, error?: string, value: number | null, steps: object[] }}
 */
export function factorial(n) {
    const err = checkWhole(n, RECURSION_LIMITS.factorial, "n");
    if (err) return fail(err);
    const t = new CallTracer();
    const value = factorialCall(t, n, 1);
    t.record("done", 3, `Done: ${n}! = ${value}, using ${plural(t.calls, "call")} and a maximum stack depth of ${t.maxDepth}.`);
    return { ok: true, value, steps: t.steps };
}

/* ---------------- naive Fibonacci ---------------- */

function ordinal(k) {
    const s = k % 100 >= 11 && k % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[k % 10] || "th");
    return `${k}${s}`;
}

function fibCall(t, n, callLine, seen) {
    const caller = t.stack.at(-1);
    seen[n] = (seen[n] || 0) + 1;
    const frame = t.enter(`fib(${n})`, n);
    const repeatNote = seen[n] > 1
        ? ` This is the ${ordinal(seen[n])} time fib(${n}) is computed: naive recursion does not remember answers.`
        : "";
    const branch = callLine === 3 ? "left branch, n − 1" : "right branch, n − 2";
    t.record("call", callLine, caller
        ? `${caller.label} calls fib(${n}) (${branch}).${repeatNote}`
        : `Call fib(${n}). This is the root of the call tree.`,
    { frameId: frame.id });

    if (n < 2) {
        t.record("base-case", 2, `n = ${n} < 2: base case, fib(${n}) = ${n}.`, { frameId: frame.id });
        t.leave(frame, n);
        t.record("return", 2, caller
            ? `fib(${n}) returns ${n} to ${caller.label}.`
            : `fib(${n}) returns ${n}. That is the final answer.`,
        { frameId: frame.id, returned: { id: frame.id, value: n } });
        return n;
    }

    const a = fibCall(t, n - 1, 3, seen);
    const b = fibCall(t, n - 2, 4, seen);
    const result = a + b;
    t.leave(frame, result);
    t.record("return", 5, caller
        ? `fib(${n}) = fib(${n - 1}) + fib(${n - 2}) = ${a} + ${b} = ${result}. It returns ${result} to ${caller.label}.`
        : `fib(${n}) = fib(${n - 1}) + fib(${n - 2}) = ${a} + ${b} = ${result}. That is the final answer.`,
    { frameId: frame.id, returned: { id: frame.id, value: result } });
    return result;
}

/**
 * Naive recursive Fibonacci with the full call tree. n must be 0 to 8.
 * fib(n) makes 2·fib(n + 1) − 1 calls.
 */
export function fibonacciNaive(n) {
    const err = checkWhole(n, RECURSION_LIMITS.fibonacciNaive, "n");
    if (err) return fail(err);
    const t = new CallTracer();
    const seen = [];
    const value = fibCall(t, n, 1, seen);

    // Point at the most-repeated non-trivial subproblem (k ≥ 2) when there is one.
    let worst = null;
    for (const minK of [2, 0]) {
        for (let k = minK; k < seen.length; k++) {
            if (seen[k] > 1 && (worst === null || seen[k] > seen[worst])) worst = k;
        }
        if (worst !== null) break;
    }
    const repeatText = worst === null
        ? "No value was computed twice for this small n."
        : `fib(${worst}) alone was computed ${seen[worst]} times. Memoization (dynamic programming) computes each value once.`;
    t.record("done", 5, `Done: fib(${n}) = ${value}, using ${plural(t.calls, "call")} with a maximum stack depth of ${t.maxDepth}. ${repeatText}`, {
        callCounts: seen.map(c => c || 0),
    });
    return { ok: true, value, steps: t.steps };
}

/* ---------------- Tower of Hanoi ---------------- */

function hanoiLabel(n, from, to, via) {
    return `hanoi(${n}, ${from}→${to} via ${via})`;
}

function hanoiCall(t, n, from, to, via, callLine, total) {
    const caller = t.stack.at(-1);
    const frame = t.enter(hanoiLabel(n, from, to, via), n, { n, from, to, via });
    const intro = n === 1
        ? `a single disc can move directly from ${from} to ${to}.`
        : `to move ${n} discs from ${from} to ${to}, first move the top ${n - 1} out of the way onto ${via}.`;
    t.record("call", callLine, caller
        ? `${caller.label} calls ${frame.label}: ${intro}`
        : `Call ${frame.label}: ${intro}`,
    { frameId: frame.id });

    const doMove = (line) => {
        const disc = t.pegs[from].at(-1);
        const message = `Move disc ${disc} from ${from} to ${to} (move ${t.moves + 1} of ${total}).`;
        t.pegs[to].push(t.pegs[from].pop());
        t.moves++;
        t.moveList.push({ disc, from, to });
        t.record("move", line, message, { frameId: frame.id, move: { disc, from, to } });
    };

    if (n === 1) {
        doMove(2);
        t.leave(frame, null);
        t.record("return", 2, `${frame.label} is finished and returns${caller ? ` to ${caller.label}` : ""}.`,
            { frameId: frame.id, returned: { id: frame.id, value: null } });
        return;
    }

    hanoiCall(t, n - 1, from, via, to, 3, total);
    doMove(4);
    hanoiCall(t, n - 1, via, to, from, 5, total);
    t.leave(frame, null);
    t.record("return", 6, caller
        ? `${frame.label} is finished: all ${n} discs are on ${to}. Return to ${caller.label}.`
        : `${frame.label} is finished: all ${n} discs are on ${to}.`,
    { frameId: frame.id, returned: { id: frame.id, value: null } });
}

/**
 * Tower of Hanoi with 1 to 5 discs, moving the tower from peg A to peg C.
 * value = { moveCount, moves: [{ disc, from, to }] }; moveCount = 2^n − 1.
 */
export function towerOfHanoi(n) {
    const err = checkWhole(n, RECURSION_LIMITS.towerOfHanoi, "Number of discs");
    if (err) return fail(err);
    const t = new CallTracer();
    t.pegs = { A: [], B: [], C: [] };
    for (let d = n; d >= 1; d--) t.pegs.A.push(d);
    t.moves = 0;
    t.moveList = [];
    t.extra = () => ({
        pegs: { A: t.pegs.A.slice(), B: t.pegs.B.slice(), C: t.pegs.C.slice() },
        moves: t.moves,
    });
    const total = 2 ** n - 1;

    hanoiCall(t, n, "A", "C", "B", 1, total);
    t.record("done", 6, `Done: all ${plural(n, "disc")} moved from A to C in ${plural(t.moves, "move")} (2^${n} − 1 = ${total}), using ${plural(t.calls, "call")}.`);
    return { ok: true, value: { moveCount: t.moves, moves: t.moveList }, steps: t.steps };
}


export const RECURSION_INFO = {
    factorial: {
        name: "Factorial (recursive)",
        run: factorial,
        limits: RECURSION_LIMITS.factorial,
        pseudocode: [
            "function fact(n)",
            "    if n ≤ 1: return 1            (base case)",
            "    return n × fact(n − 1)        (recursive case)",
        ],
        stepTypes: ["call", "base-case", "return", "done"],
        complexity: {
            best: "O(n)",
            average: "O(n)",
            worst: "O(n)",
            space: "O(n) call stack",
            calls: "n calls for n ≥ 1 (1 call for n = 0)",
        },
        summary: "Each call waits for a smaller call to finish, so the stack grows to depth n before the first return. Then the answers multiply back up as frames are popped.",
    },
    fibonacciNaive: {
        name: "Fibonacci (naive recursion)",
        run: fibonacciNaive,
        limits: RECURSION_LIMITS.fibonacciNaive,
        pseudocode: [
            "function fib(n)",
            "    if n < 2: return n            (base case)",
            "    a ← fib(n − 1)",
            "    b ← fib(n − 2)",
            "    return a + b",
        ],
        stepTypes: ["call", "base-case", "return", "done"],
        complexity: {
            best: "O(φⁿ)",
            average: "O(φⁿ)",
            worst: "O(φⁿ) ≈ O(2ⁿ) calls",
            space: "O(n) call stack",
            calls: "2·fib(n + 1) − 1 calls",
        },
        summary: "Two recursive calls per level build a call tree that grows exponentially (φ ≈ 1.618 per level), because the same subproblems are solved again and again. Compare with the memoized and table versions in dynamic programming.",
    },
    towerOfHanoi: {
        name: "Tower of Hanoi",
        run: towerOfHanoi,
        limits: RECURSION_LIMITS.towerOfHanoi,
        pseudocode: [
            "function hanoi(n, from, to, via)",
            "    if n = 1: move disc 1 from → to; return",
            "    hanoi(n − 1, from, via, to)",
            "    move disc n from → to",
            "    hanoi(n − 1, via, to, from)",
            "    return",
        ],
        stepTypes: ["call", "move", "return", "done"],
        complexity: {
            best: "O(2ⁿ)",
            average: "O(2ⁿ)",
            worst: "O(2ⁿ)",
            space: "O(n) call stack",
            moves: "2ⁿ − 1 moves (the minimum possible)",
        },
        summary: "To move n discs, move the top n − 1 out of the way, move the largest disc, then move the n − 1 back on top. Like merge sort and quick sort (see Sorting), it splits a problem into smaller copies of itself.",
    },
};
