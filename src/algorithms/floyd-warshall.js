/**
 * Floyd-Warshall all-pairs shortest paths that records real execution steps. C33, same
 * conventions as shortest-paths.js (C26).
 *
 * Inputs
 * - `floydWarshall(input)` takes either a real `Graph` (src/structures/graph.js) or a plain
 *   snapshot `{ directed, weighted, vertices, edges: [{ from, to, weight }] }` in the shape
 *   `Graph#snapshot()` returns. The input is read once and never mutated.
 * - Unweighted graphs count every edge as weight 1 (Graph stores weight 1 on unweighted edges,
 *   exactly what Dijkstra and Bellman-Ford use).
 * - A plain snapshot with `weighted: true` may carry any finite weight, including negative ones
 *   (the Graph class itself only allows 1..99). Directed self-loops are allowed in a plain
 *   snapshot so a negative self-loop (the smallest negative cycle) can be tested; undirected
 *   self-loops, duplicate edges and more than 12 vertices are rejected, as in Graph.
 * - Undirected edges are expanded into two arcs u → v and v → u with the same weight. A
 *   negative undirected edge is therefore a negative cycle (u → v → u) on its own.
 *
 * Matrices
 * - Rows and columns follow `vertices` (ascending vertex IDs, not always 0..V−1).
 * - `dist[r][c]` is a number, or `null` for "no path" (shown as ∞). No Infinity, no -1.
 * - `next[r][c]` is the vertex ID of the first hop on the best path, or `null` for "no path".
 *   `next[r][r]` is the row's own vertex.
 * - Relaxation uses a strict `<`, so an equally short path never replaces an earlier one.
 *
 * Results
 *   { ok: true, value: { kind: "floydWarshall", vertices, dist, next, negativeCycle,
 *                        negativeCycleVertices, comparisons, updates, graph, path(u, v) }, steps }
 *   invalid input: { ok: false, error, steps: [] }
 *
 * Step shape (every step carries its own deep copies; nothing is shared between steps):
 * {
 *   type: "init" | "pivot" | "compare" | "improve" | "check" | "done",
 *   k, i, j,                   // vertex IDs (null when not relevant to the step)
 *   highlight: [{ row, col, role: "ik" | "kj" | "ij" }],   // matrix indices; [] if none
 *   viaK,                      // compare/improve: dist[i][k] + dist[k][j]; else null
 *   oldDist,                   // compare/improve: dist[i][j] before the step (null = ∞); else null
 *   improves,                  // compare: whether viaK < oldDist; improve: true; else null
 *   vertices: number[], dist: (number | null)[][], next: (number | null)[][],
 *   comparisons, updates,      // running counters
 *   negativeCycleVertices: number[],   // filled from the "check" step on
 *   line, message
 * }
 */

import { Graph, GRAPH_LIMITS } from "../structures/graph.js";

/* ---------- registry ---------- */

const FLOYD_WARSHALL_CODE = [
    "Floyd-Warshall(G):",
    "    dist[i][j] ← w(i, j) if edge i → j, else ∞;  next[i][j] ← j or none",
    "    dist[i][i] ← min(0, dist[i][i]);  next[i][i] ← i",
    "    for each vertex k   (pivot: paths may now pass through k)",
    "        for each vertex i",
    "            for each vertex j",
    "                if dist[i][k] + dist[k][j] < dist[i][j]   (skip if either is ∞)",
    "                    dist[i][j] ← dist[i][k] + dist[k][j]",
    "                    next[i][j] ← next[i][k]",
    "    for each vertex i: if dist[i][i] < 0: i is on a negative cycle",
    "    return dist, next",
];

export const FLOYD_WARSHALL_INFO = Object.freeze({
    name: "Floyd-Warshall algorithm",
    short: "Floyd-Warshall",
    pseudocode: Object.freeze(FLOYD_WARSHALL_CODE),
    complexity: Object.freeze({
        time: "O(V³)",
        timeList: "O(V³)",
        timeMatrix: "O(V³)",
        best: "O(V³)",
        average: "O(V³)",
        worst: "O(V³)",
        space: "O(V²)",
        note:
            "Three nested loops over the vertices run V³ times no matter how many edges there are, " +
            "so it suits small or dense graphs. The dist and next matrices take V² space.",
    }),
    negativeWeights: true,
    summary:
        "Finds the cheapest path between every pair of vertices at once. It keeps a distance matrix " +
        "and lets each vertex k in turn act as a stopover: whenever going i → k → j is cheaper than " +
        "the best i → j found so far, the cell is updated. Negative edges are fine; a negative value " +
        "on the diagonal at the end means a negative cycle.",
});

/* ---------- helpers ---------- */

const fail = (error) => ({ ok: false, error, steps: [] });
const fmt = (d) => (d === Infinity ? "∞" : String(d));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Read-only view: { directed, weighted, vertices (ascending), arcs: [{from, to, weight}], snap }. */
function networkFromGraph(graph) {
    if (graph.isEmpty()) return { error: "The graph is empty. Add at least one vertex first." };
    const snap = graph.snapshot();
    const arcs = [];
    for (const e of snap.edges) {
        arcs.push({ from: e.from, to: e.to, weight: e.weight });
        if (!snap.directed) arcs.push({ from: e.to, to: e.from, weight: e.weight });
    }
    return { net: { directed: snap.directed, weighted: snap.weighted, vertices: snap.vertices, arcs, snap } };
}

/** Validate a plain snapshot `{ directed, weighted, vertices, edges }`. Any finite weight if weighted. */
function networkFromSnapshot(raw) {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
        return { error: "Expected a Graph or a snapshot { directed, weighted, vertices, edges }." };
    }
    const { directed = false, weighted = true, vertices, edges = [] } = raw;
    if (typeof directed !== "boolean") return { error: `"directed" must be a boolean.` };
    if (typeof weighted !== "boolean") return { error: `"weighted" must be a boolean.` };
    if (!Array.isArray(vertices) || !Array.isArray(edges)) return { error: `"vertices" and "edges" must be arrays.` };
    if (vertices.length === 0) return { error: "The graph is empty. Add at least one vertex first." };
    if (vertices.length > GRAPH_LIMITS.maxVertices) {
        return { error: `Floyd-Warshall here supports at most ${GRAPH_LIMITS.maxVertices} vertices (got ${vertices.length}).` };
    }
    const ids = new Set();
    for (const v of vertices) {
        if (typeof v !== "number" || !Number.isInteger(v)) return { error: `Vertex ${String(v)} must be an integer.` };
        if (ids.has(v)) return { error: `Vertex ${v} is listed twice.` };
        ids.add(v);
    }
    const arcs = [];
    const seen = new Set();
    const addArc = (from, to, weight) => {
        const key = `${from}->${to}`;
        if (seen.has(key)) return `Edge ${from} → ${to} appears twice.`;
        seen.add(key);
        arcs.push({ from, to, weight });
        return null;
    };
    const kept = [];
    for (const [idx, e] of edges.entries()) {
        if (e === null || typeof e !== "object") return { error: `Edge at index ${idx} must be { from, to, weight }.` };
        const { from, to } = e;
        if (!ids.has(from) || !ids.has(to)) return { error: `Edge at index ${idx} uses a vertex that is not listed.` };
        let weight;
        if (weighted) {
            weight = e.weight;
            if (typeof weight !== "number" || !Number.isFinite(weight)) {
                return { error: `Edge ${from} → ${to} needs a finite numeric weight.` };
            }
        } else {
            if (e.weight !== undefined && e.weight !== null && e.weight !== 1) {
                return { error: `Unweighted edge ${from} → ${to} must have weight 1 or none (got ${String(e.weight)}).` };
            }
            weight = 1;
        }
        if (!directed && from === to) return { error: `Undirected self-loop ${from}–${to} is not allowed.` };
        const err = addArc(from, to, weight) ?? (directed ? null : addArc(to, from, weight));
        if (err) return { error: err };
        kept.push({ from, to, weight });
    }
    const sortedIds = [...ids].sort((a, b) => a - b);
    const snap = {
        directed,
        weighted,
        vertices: sortedIds,
        edges: kept
            .map((x) => (!directed && x.from > x.to ? { from: x.to, to: x.from, weight: x.weight } : { ...x }))
            .sort((x, y) => x.from - y.from || x.to - y.to),
    };
    return { net: { directed, weighted, vertices: sortedIds, arcs, snap } };
}

const toJson = (d) => (d === Infinity ? null : d);

/* ---------- tracer ---------- */

class FwTracer {
    constructor(net) {
        this.net = net;
        this.vertices = net.vertices;
        this.index = new Map(net.vertices.map((v, r) => [v, r]));
        const n = net.vertices.length;
        /** Internal working matrices: Infinity / null inside, converted on snapshot. */
        this.dist = Array.from({ length: n }, () => new Array(n).fill(Infinity));
        this.next = Array.from({ length: n }, () => new Array(n).fill(null));
        this.comparisons = 0;
        this.updates = 0;
        this.negativeCycleVertices = [];
        this.steps = [];
    }

    arrow(u, v) {
        return this.net.directed ? `${u} → ${v}` : `${u}–${v}`;
    }

    distJson() {
        return this.dist.map((row) => row.map(toJson));
    }

    /** Record a snapshot AFTER the event has happened. */
    record(type, { k = null, i = null, j = null, highlight = [], viaK = null, oldDist = null, improves = null, line, message }) {
        this.steps.push({
            type,
            k,
            i,
            j,
            highlight: highlight.map((h) => ({ ...h })),
            viaK: viaK === null ? null : toJson(viaK),
            oldDist: oldDist === null ? null : toJson(oldDist),
            improves,
            vertices: this.vertices.slice(),
            dist: this.distJson(),
            next: this.next.map((row) => row.slice()),
            comparisons: this.comparisons,
            updates: this.updates,
            negativeCycleVertices: this.negativeCycleVertices.slice(),
            line,
            message,
        });
    }
}

function describeNet(net) {
    const edgeCount = net.snap.edges.length;
    return (
        `${net.directed ? "a directed" : "an undirected"} ${net.weighted ? "weighted" : "unweighted"} graph with ` +
        `${plural(net.vertices.length, "vertex", "vertices")} and ${plural(edgeCount, "edge", "edges")}`
    );
}

function runFloydWarshall(net) {
    const t = new FwTracer(net);
    const V = t.vertices;
    const n = V.length;
    const { dist, next } = t;

    // Lines 2-3: edge weights, then the diagonal.
    for (const { from, to, weight } of net.arcs) {
        const r = t.index.get(from);
        const c = t.index.get(to);
        dist[r][c] = weight;
        next[r][c] = to;
    }
    const negLoops = [];
    for (let r = 0; r < n; r++) {
        if (dist[r][r] < 0) negLoops.push(V[r]);
        dist[r][r] = Math.min(0, dist[r][r]);
        next[r][r] = V[r];
    }
    t.record("init", {
        line: 3,
        message:
            `Fill the matrix for ${describeNet(net)}: dist[i][j] is the edge weight i → j, or ∞ when there is ` +
            `no direct edge, and every diagonal cell dist[i][i] is 0 (staying put costs nothing).` +
            (net.weighted ? `` : ` Unweighted: every edge costs 1.`) +
            (net.directed ? `` : ` Each undirected edge fills both dist[u][v] and dist[v][u].`) +
            (negLoops.length ? ` Negative self-loops keep their weight on the diagonal: ${negLoops.join(", ")}.` : ``) +
            ` next[i][j] = j for each edge, so the first hop is the edge itself.`,
    });

    for (let kr = 0; kr < n; kr++) {
        const k = V[kr];
        t.record("pivot", {
            k,
            line: 4,
            message:
                `Pivot k = ${k}: from now on paths may pass through ${k}. For every pair (i, j), check whether ` +
                `going i → ${k} → j beats the best i → j found so far (row ${k} and column ${k} supply the two halves).`,
        });
        for (let ir = 0; ir < n; ir++) {
            const i = V[ir];
            const dik = dist[ir][kr];
            if (dik === Infinity) continue; // nothing can go i → k yet
            for (let jr = 0; jr < n; jr++) {
                const j = V[jr];
                const dkj = dist[kr][jr];
                if (dkj === Infinity) continue;
                const old = dist[ir][jr];
                const via = dik + dkj;
                const better = via < old;
                const highlight = [
                    { row: ir, col: kr, role: "ik" },
                    { row: kr, col: jr, role: "kj" },
                    { row: ir, col: jr, role: "ij" },
                ];
                t.comparisons++;
                t.record("compare", {
                    k,
                    i,
                    j,
                    highlight,
                    viaK: via,
                    oldDist: old,
                    improves: better,
                    line: 7,
                    message:
                        `Compare dist[${i}][${k}] + dist[${k}][${j}] = ${dik} + ${dkj} = ${via} with ` +
                        `dist[${i}][${j}] = ${fmt(old)}: ` +
                        (better ? `${via} < ${fmt(old)}, so going through ${k} is shorter.` : `not shorter, keep ${fmt(old)}.`),
                });
                if (better) {
                    const hop = next[ir][kr];
                    dist[ir][jr] = via;
                    next[ir][jr] = hop;
                    t.updates++;
                    t.record("improve", {
                        k,
                        i,
                        j,
                        highlight,
                        viaK: via,
                        oldDist: old,
                        improves: true,
                        line: 8,
                        message:
                            `Update dist[${i}][${j}]: ${fmt(old)} → ${via} (via ${k}), and next[${i}][${j}] = ` +
                            `next[${i}][${k}] = ${hop}, so the best path from ${i} to ${j} now starts with ` +
                            `${t.arrow(i, hop)}.`,
                    });
                }
            }
        }
    }

    for (let r = 0; r < n; r++) if (dist[r][r] < 0) t.negativeCycleVertices.push(V[r]);
    const negCount = t.negativeCycleVertices.length;
    t.record("check", {
        line: 10,
        message: negCount
            ? `Check the diagonal: dist[i][i] < 0 for ${t.negativeCycleVertices.join(", ")}. Each of these ` +
              `vertices sits on a negative cycle (going around it lowers the cost forever), so shortest ` +
              `paths that can reach such a cycle do not exist.`
            : `Check the diagonal: every dist[i][i] is 0, so there is no negative cycle.`,
    });

    let unreachable = 0;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (dist[r][c] === Infinity) unreachable++;
    t.record("done", {
        line: 11,
        message: negCount
            ? `Done after ${plural(t.comparisons, "comparison", "comparisons")} and ` +
              `${plural(t.updates, "update", "updates")}, but a negative cycle was found, so the ` +
              `distances that can pass through it are not real shortest paths.`
            : `Done after ${plural(t.comparisons, "comparison", "comparisons")} and ` +
              `${plural(t.updates, "update", "updates")}. Every cell now holds the shortest distance; ` +
              `follow next[i][j] hop by hop to rebuild any path.` +
              (unreachable ? ` Cells still ∞ have no path at all (${plural(unreachable, "pair", "pairs")}).` : ``),
    });
    return t;
}

/* ---------- path reconstruction ---------- */

/**
 * Rebuild the shortest path u → v from a Floyd-Warshall result value.
 * Returns the vertex list `[u, ..., v]`, or `null` when there is no path, when u or v is not in
 * the graph, or when the pair can reach a negative cycle (no shortest path exists).
 */
export function reconstructPath(value, u, v) {
    if (!value || !Array.isArray(value.vertices)) return null;
    const index = new Map(value.vertices.map((x, r) => [x, r]));
    if (!index.has(u) || !index.has(v)) return null;
    const ur = index.get(u);
    const vr = index.get(v);
    if (value.dist[ur][vr] === null) return null;
    if (value.negativeCycle) {
        // u → v is undefined if some vertex x on a negative cycle lies on a u → x → v route.
        for (const x of value.negativeCycleVertices) {
            const xr = index.get(x);
            if (value.dist[ur][xr] !== null && value.dist[xr][vr] !== null) return null;
        }
    }
    const path = [u];
    let cur = u;
    while (cur !== v) {
        cur = value.next[index.get(cur)][vr];
        if (cur === null || path.length > value.vertices.length) return null;
        path.push(cur);
    }
    return path;
}

/* ---------- entry point ---------- */

/**
 * Floyd-Warshall on a `Graph` or a plain snapshot `{ directed, weighted, vertices, edges }`.
 * Plain snapshots may use negative weights. A negative cycle still gives ok:true with
 * `value.negativeCycle === true` and `value.negativeCycleVertices` (vertices with dist[i][i] < 0).
 */
export function floydWarshall(input) {
    const built = input instanceof Graph ? networkFromGraph(input) : networkFromSnapshot(input);
    if (built.error) return fail(built.error);
    const t = runFloydWarshall(built.net);
    const value = {
        kind: "floydWarshall",
        vertices: t.vertices.slice(),
        dist: t.distJson(),
        next: t.next.map((row) => row.slice()),
        negativeCycle: t.negativeCycleVertices.length > 0,
        negativeCycleVertices: t.negativeCycleVertices.slice(),
        comparisons: t.comparisons,
        updates: t.updates,
        graph: built.net.snap,
    };
    Object.defineProperty(value, "path", {
        value: (u, v) => reconstructPath(value, u, v),
        enumerable: false,
    });
    return { ok: true, value, steps: t.steps };
}
