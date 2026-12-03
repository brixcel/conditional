import { test } from "node:test";
import assert from "node:assert/strict";
import { Graph } from "../src/structures/graph.js";
import { floydWarshall } from "../src/algorithms/floyd-warshall.js";
import {
    fmtApsp,
    pivotIndex,
    apspCell,
    apspNextCell,
    apspVertexRoles,
    nextPivotIndex,
    apspPathSummary,
} from "../src/pages/graph-apsp-view.js";

function mulberry32(seed) {
    return () => {
        seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// The C33 sample: directed weighted, 4 vertices.
const SAMPLE = Graph.from({
    directed: true,
    weighted: true,
    vertices: [0, 1, 2, 3],
    edges: [
        { from: 0, to: 1, weight: 3 }, { from: 0, to: 3, weight: 7 }, { from: 1, to: 0, weight: 8 },
        { from: 1, to: 2, weight: 2 }, { from: 2, to: 0, weight: 5 }, { from: 2, to: 3, weight: 1 },
        { from: 3, to: 0, weight: 2 },
    ],
}).value;

const run = (g) => {
    const res = floydWarshall(g);
    assert.equal(res.ok, true);
    return res;
};

test("fmtApsp: numbers as text, null as ∞", () => {
    assert.equal(fmtApsp(0), "0");
    assert.equal(fmtApsp(15), "15");
    assert.equal(fmtApsp(-2), "-2");
    assert.equal(fmtApsp(null), "∞");
});

test("sample run: 78 steps, expected final matrix", () => {
    const { steps, value } = run(SAMPLE);
    assert.equal(steps.length, 78);
    assert.equal(value.comparisons, 60);
    assert.equal(value.updates, 11);
    const last = steps.at(-1);
    const grid = last.dist.map((row, r) => row.map((_, c) => apspCell(last, r, c).text));
    assert.deepEqual(grid, [["0", "3", "5", "6"], ["5", "0", "2", "3"], ["3", "6", "0", "1"], ["2", "5", "7", "0"]]);
});

test("apspCell: roles, pivot row / column and the spoken sentence on a compare step", () => {
    const { steps } = run(SAMPLE);
    // k = 0, i = 1, j = 0: ik = (1,0), kj = (0,0), ij = (1,0).
    const s = steps.find((x) => x.type === "compare" && x.k === 0 && x.i === 1 && x.j === 0);
    assert.equal(pivotIndex(s), 0);
    const ikij = apspCell(s, 1, 0);
    assert.deepEqual(ikij.roles, ["ik", "ij"]);
    assert.equal(ikij.tag, "ik·ij");
    assert.equal(ikij.pivot, true);
    assert.equal(ikij.improved, false);
    assert.equal(ikij.delta, "");
    assert.match(ikij.sr, /dist 1 to 0: 8/);
    assert.match(ikij.sr, /pivot column/);
    assert.match(ikij.sr, /kept/);
    const kj = apspCell(s, 0, 0);
    assert.deepEqual(kj.roles, ["kj"]);
    assert.match(kj.sr, /pivot row and column/);
    const plain = apspCell(s, 2, 3);
    assert.deepEqual(plain.roles, []);
    assert.equal(plain.tag, "");
    assert.equal(plain.pivot, false);
});

test("apspCell: the improved cell shows old → new (∞ → 15 for 1 → 3 via 0)", () => {
    const { steps } = run(SAMPLE);
    const s = steps.find((x) => x.type === "improve");
    assert.equal(s.k, 0);
    assert.equal(s.i, 1);
    assert.equal(s.j, 3);
    const m = apspCell(s, 1, 3);
    assert.equal(m.improved, true);
    assert.equal(m.value, 15);
    assert.equal(m.text, "15");
    assert.equal(m.delta, "∞ → 15");
    assert.match(m.sr, /just improved from infinity to 15/);
    // Only the ij cell is flagged.
    assert.equal(apspCell(s, 1, 0).improved, false);
    assert.equal(apspCell(s, 0, 3).improved, false);
});

test("apspCell: ∞ cells before any improvement", () => {
    const { steps } = run(SAMPLE);
    const init = steps[0];
    const m = apspCell(init, 1, 3);
    assert.equal(m.value, null);
    assert.equal(m.text, "∞");
    assert.match(m.sr, /infinity, no path yet/);
    assert.equal(pivotIndex(init), -1);
    assert.equal(m.pivot, false);
});

test("apspNextCell: first hop, none, and the changed flag on improve", () => {
    const { steps } = run(SAMPLE);
    const init = steps[0];
    assert.deepEqual(apspNextCell(init, 1, 3), { text: "—", sr: "next hop 1 to 3: none", changed: false });
    assert.equal(apspNextCell(init, 0, 1).text, "1");
    const imp = steps.find((x) => x.type === "improve");
    const c = apspNextCell(imp, 1, 3);
    assert.equal(c.text, "0");
    assert.equal(c.changed, true);
    const last = steps.at(-1);
    assert.equal(apspNextCell(last, 1, 0).text, "2");
});

test("apspVertexRoles: i, j, k badges joined when one vertex plays several roles", () => {
    assert.deepEqual([...apspVertexRoles({ i: 1, j: 3, k: 0 })], [[1, "i"], [3, "j"], [0, "k"]]);
    assert.deepEqual([...apspVertexRoles({ i: 0, j: 0, k: 0 })], [[0, "i=j=k"]]);
    assert.deepEqual([...apspVertexRoles({ i: 2, j: 0, k: 2 })], [[2, "i=k"], [0, "j"]]);
    assert.deepEqual([...apspVertexRoles({ i: null, j: null, k: 1 })], [[1, "k"]]);
    assert.deepEqual([...apspVertexRoles({ i: null, j: null, k: null })], []);
});

test("nextPivotIndex: pivots in order, then check, then done, then nothing", () => {
    const { steps } = run(SAMPLE);
    const landed = [];
    for (let at = 0; at !== -1; at = nextPivotIndex(steps, at)) landed.push(at);
    const kinds = landed.slice(1).map((s) => (steps[s].type === "pivot" ? `pivot ${steps[s].k}` : steps[s].type));
    assert.deepEqual(kinds, ["pivot 0", "pivot 1", "pivot 2", "pivot 3", "check", "done"]);
    assert.equal(nextPivotIndex(steps, steps.length - 1), -1);
    // From the middle of k = 1's block it lands on k = 2.
    const mid = steps.findIndex((s) => s.type === "compare" && s.k === 1);
    assert.equal(steps[nextPivotIndex(steps, mid)].k, 2);
    assert.equal(nextPivotIndex([], 0), -1);
});

test("nextPivotIndex: a complete 12-vertex graph (1,700+ steps) needs only 14 jumps", () => {
    const vertices = Array.from({ length: 12 }, (_, i) => i);
    const edges = [];
    for (let u = 0; u < 12; u++) for (let v = u + 1; v < 12; v++) edges.push({ from: u, to: v, weight: 1 + ((u * 7 + v * 3) % 9) });
    const g = Graph.from({ directed: false, weighted: true, vertices, edges }).value;
    const { steps } = run(g);
    assert.ok(steps.length >= 1700, `expected 1,700+ steps, got ${steps.length}`);
    let jumps = 0;
    for (let at = 0; (at = nextPivotIndex(steps, at)) !== -1;) jumps += 1;
    assert.equal(jumps, 14); // 12 pivots + check + done
});

test("apspPathSummary: sample path 1 → 0 is 1 → 2 → 3 → 0 (3 edges, weight 2 + 1 + 2 = 5)", () => {
    const { value } = run(SAMPLE);
    const s = apspPathSummary(value, 1, 0);
    assert.equal(s.ok, true);
    assert.deepEqual(s.path, [1, 2, 3, 0]);
    assert.equal(s.total, 5);
    assert.deepEqual(s.edges, [[1, 2], [2, 3], [3, 0]]);
    assert.equal(s.text, "Path from 1 to 0: 1 → 2 → 3 → 0, total weight 5 (3 edges).");
});

test("apspPathSummary: same vertex, unreachable, unknown vertex, negative cycle", () => {
    const { value } = run(SAMPLE);
    const self = apspPathSummary(value, 2, 2);
    assert.equal(self.ok, true);
    assert.deepEqual(self.path, [2]);
    assert.deepEqual(self.edges, []);
    assert.equal(self.text, "Path from 2 to 2: 2 (stay put), total weight 0.");

    const split = run(Graph.from({ directed: true, weighted: false, vertices: [0, 1, 2], edges: [{ from: 0, to: 1, weight: 1 }] }).value).value;
    const none = apspPathSummary(split, 1, 0);
    assert.equal(none.ok, false);
    assert.equal(none.path, null);
    assert.match(none.text, /0 cannot be reached from 1 \(distance ∞\)/);
    assert.match(apspPathSummary(split, 0, 9).text, /9 is not in the graph/);

    const neg = run({ directed: true, weighted: true, vertices: [0, 1, 2], edges: [
        { from: 0, to: 1, weight: 1 }, { from: 1, to: 2, weight: -3 }, { from: 2, to: 1, weight: 1 },
    ] }).value;
    assert.equal(neg.negativeCycle, true);
    assert.match(apspPathSummary(neg, 0, 2).text, /negative cycle/);
});

test("apspPathSummary property: 300 random graphs, every path follows real edges and sums to dist", () => {
    const rand = mulberry32(3303);
    for (let t = 0; t < 300; t++) {
        const n = 1 + Math.floor(rand() * 8);
        const directed = rand() < 0.5;
        const weighted = rand() < 0.6;
        const vertices = Array.from({ length: n }, (_, i) => i);
        const edges = [];
        const seen = new Set();
        for (let u = 0; u < n; u++) {
            for (let v = 0; v < n; v++) {
                if (u === v || rand() > 0.3) continue;
                const key = directed ? `${u}-${v}` : `${Math.min(u, v)}-${Math.max(u, v)}`;
                if (seen.has(key)) continue;
                seen.add(key);
                edges.push({ from: u, to: v, weight: weighted ? 1 + Math.floor(rand() * 20) : 1 });
            }
        }
        const g = Graph.from({ directed, weighted, vertices, edges }).value;
        const { value } = run(g);
        const w = new Map();
        for (const e of g.edges()) {
            w.set(`${e.from}-${e.to}`, e.weight);
            if (!directed) w.set(`${e.to}-${e.from}`, e.weight);
        }
        for (const u of vertices) {
            for (const v of vertices) {
                const s = apspPathSummary(value, u, v);
                const d = value.dist[u][v];
                if (d === null) {
                    assert.equal(s.ok, false);
                    continue;
                }
                assert.equal(s.ok, true, `case ${t}: ${u} → ${v}`);
                assert.equal(s.path[0], u);
                assert.equal(s.path.at(-1), v);
                let sum = 0;
                for (const [a, b] of s.edges) {
                    assert.ok(w.has(`${a}-${b}`), `case ${t}: ${a} → ${b} is not an edge`);
                    sum += w.get(`${a}-${b}`);
                }
                assert.equal(sum, d, `case ${t}: ${u} → ${v}`);
                assert.equal(s.total, d);
            }
        }
    }
});
