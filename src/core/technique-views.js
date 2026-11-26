/**
 * Pure, DOM-free helpers for the Algorithm Techniques page (C25).
 *
 * Everything here derives display data from recorded steps (call trees, board
 * squares, peg contents). Nothing invents a state: the renderer only decides
 * where to draw what the algorithm already recorded.
 */

/**
 * Flat call-tree nodes ({ id, parentId }) to the `{ nodes: [{ id, children }], rootId }`
 * shape that layoutGeneralTree in tree-layout.js expects. Children keep call order (id order).
 * @param {Array<{ id: number, parentId: number | null }>} flat
 */
export function toGeneralTree(flat) {
    if (!Array.isArray(flat) || flat.length === 0) return { nodes: [], rootId: null };
    const byId = new Map();
    for (const n of flat) byId.set(n.id, { id: n.id, children: [] });
    let rootId = null;
    const ordered = flat.slice().sort((a, b) => a.id - b.id);
    for (const n of ordered) {
        if (n.parentId === null || n.parentId === undefined || !byId.has(n.parentId)) {
            if (rootId === null) rootId = n.id;
            continue;
        }
        byId.get(n.parentId).children.push(n.id);
    }
    return { nodes: [...byId.values()], rootId };
}

/**
 * How many times each argument has been called so far, from a recorded call tree.
 * @param {Array<{ arg: number }>} tree
 * @returns {Array<{ arg: number, count: number }>} sorted by arg, largest first
 */
export function callCountsByArg(tree) {
    const counts = new Map();
    for (const n of tree || []) counts.set(n.arg, (counts.get(n.arg) || 0) + 1);
    return [...counts.entries()].map(([arg, count]) => ({ arg, count })).sort((a, b) => b.arg - a.arg);
}

/**
 * For each call, the how-many-th call with that argument it is (1 = first time).
 * @param {Array<{ id: number, arg: number }>} tree
 * @returns {Map<number, number>} id -> ordinal
 */
export function repeatOrdinals(tree) {
    const seen = new Map();
    const out = new Map();
    for (const n of (tree || []).slice().sort((a, b) => a.id - b.id)) {
        const k = (seen.get(n.arg) || 0) + 1;
        seen.set(n.arg, k);
        out.set(n.id, k);
    }
    return out;
}

/**
 * Cells visited by recorded "traceback" steps up to and including `index`, with the
 * decision recorded at that cell: knapsack "take" / "skip", LCS "match" / "no-match".
 * @param {Array<{ type: string, cell?: [number, number] | null, decision?: string | null, match?: boolean | null }>} steps
 * @param {number} index
 * @returns {Array<{ row: number, col: number, mark: string | null }>}
 */
export function tracebackCells(steps, index) {
    const out = [];
    const last = Math.min(index, (steps || []).length - 1);
    for (let k = 0; k <= last; k++) {
        const s = steps[k];
        if (!s || s.type !== "traceback" || !Array.isArray(s.cell)) continue;
        const mark = s.decision ? s.decision : s.match === true ? "match" : s.match === false ? "no-match" : null;
        out.push({ row: s.cell[0], col: s.cell[1], mark });
    }
    return out;
}

/**
 * Squares strictly between an attacking queen and the attacked square, along the
 * column or diagonal named by `attacker.kind`. Rows are 0-based.
 * @param {{ row: number, col: number, kind: "column" | "diagonal" } | null} attacker
 * @param {{ row: number, col: number } | null} cell
 * @returns {Array<{ row: number, col: number }>}
 */
export function attackLine(attacker, cell) {
    if (!attacker || !cell) return [];
    const dr = Math.sign(cell.row - attacker.row);
    const dc = Math.sign(cell.col - attacker.col);
    const steps = Math.max(Math.abs(cell.row - attacker.row), Math.abs(cell.col - attacker.col));
    if (attacker.kind === "column" && dc !== 0) return [];
    if (attacker.kind === "diagonal" && Math.abs(cell.row - attacker.row) !== Math.abs(cell.col - attacker.col)) return [];
    const out = [];
    for (let k = 1; k < steps; k++) out.push({ row: attacker.row + k * dr, col: attacker.col + k * dc });
    return out;
}

export const HANOI_GEOMETRY = Object.freeze({
    pegGap: 150,
    discHeight: 22,
    minDiscWidth: 34,
    discStep: 20,
    baseY: 160,
    padX: 20,
});

/**
 * Disc rectangles for a Hanoi snapshot. Pegs hold disc sizes bottom first.
 * Each disc is centred on its peg; level 0 sits on the base.
 * @param {{ A: number[], B: number[], C: number[] }} pegs
 * @param {string[]} order peg names left to right
 * @param {typeof HANOI_GEOMETRY} [g]
 * @returns {Array<{ disc: number, peg: string, level: number, x: number, y: number, width: number, cx: number }>}
 */
export function hanoiDiscLayout(pegs, order, g = HANOI_GEOMETRY) {
    const out = [];
    order.forEach((peg, p) => {
        const cx = g.padX + g.pegGap / 2 + p * g.pegGap;
        (pegs[peg] || []).forEach((disc, level) => {
            const width = g.minDiscWidth + (disc - 1) * g.discStep;
            out.push({ disc, peg, level, width, cx, x: cx - width / 2, y: g.baseY - (level + 1) * g.discHeight });
        });
    });
    return out.sort((a, b) => a.disc - b.disc);
}

/** x of a time value on a timeline [0, maxTime] drawn from `left` to `left + width`. */
export function timeToX(t, maxTime, left, width) {
    if (!(maxTime > 0)) return left;
    return left + (Math.max(0, Math.min(t, maxTime)) / maxTime) * width;
}
