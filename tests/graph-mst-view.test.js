import { test } from "node:test";
import assert from "node:assert/strict";
import { Graph } from "../src/structures/graph.js";
import { kruskal, prim } from "../src/algorithms/mst.js";
import {
    mstEdgeText,
    mstEdgeKind,
    dsuRoots,
    dsuComponents,
    kruskalEdgeRows,
    primHeapSorted,
    primVertexRows,
} from "../src/pages/graph-mst-view.js";

function mulberry32(seed) {
    return () => {
        seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const SAMPLE = Graph.from({
    directed: false,
    weighted: true,
    vertices: [0, 1, 2, 3, 4, 5],
    edges: [
        { from: 0, to: 1, weight: 4 }, { from: 0, to: 2, weight: 2 }, { from: 1, to: 2, weight: 5 },
        { from: 1, to: 3, weight: 10 }, { from: 2, to: 4, weight: 3 }, { from: 3, to: 4, weight: 4 },
        { from: 3, to: 5, weight: 11 },
    ],
}).value;

function randomUndirected(rand) {
    const n = 1 + Math.floor(rand() * 10);
    const vertices = Array.from({ length: n }, (_, i) => i);
    const edges = [];
    const density = [0.1, 0.25, 0.5][Math.floor(rand() * 3)];
    for (let u = 0; u < n; u++) {
        for (let v = u + 1; v < n; v++) {
            if (rand() < density) edges.push({ from: u, to: v, weight: 1 + Math.floor(rand() * 6) });
        }
    }
    return Graph.from({ directed: false, weighted: true, vertices, edges }).value;
}

test("mstEdgeKind maps every MST step type", () => {
    for (const t of ["consider", "find", "pop", "push", "update", "keep"]) assert.equal(mstEdgeKind(t), "consider");
    assert.equal(mstEdgeKind("accept"), "accept");
    assert.equal(mstEdgeKind("reject"), "reject");
    assert.equal(mstEdgeKind("skip"), "skip");
    for (const t of ["start", "sort", "make-set", "stop-early", "add-vertex", "done"]) assert.equal(mstEdgeKind(t), null);
    assert.equal(mstEdgeText({ from: 0, to: 2, weight: 2 }), "0–2 (w 2)");
});

test("dsuRoots / dsuComponents follow parent pointers and label by smallest member", () => {
    const parent = { 0: 0, 1: 0, 2: 1, 5: 5, 7: 5, 9: 9 };
    assert.deepEqual(dsuRoots(parent, [0, 1, 2, 5, 7, 9]), { 0: 0, 1: 0, 2: 0, 5: 5, 7: 5, 9: 9 });
    const c = dsuComponents(parent, [9, 7, 5, 2, 1, 0]);
    assert.deepEqual(c.groups, [[0, 1, 2], [5, 7], [9]]);
    assert.deepEqual(c.label, { 0: 0, 1: 0, 2: 0, 5: 5, 7: 5, 9: 9 });
});

test("Kruskal sample: sorted-edge tags at the end and mid-run", () => {
    const res = kruskal(SAMPLE);
    const sorted = res.value.sortedEdges;
    const end = kruskalEdgeRows(res.steps.at(-1), sorted);
    assert.deepEqual(end.map((r) => `${mstEdgeText(r.edge)} ${r.status}`), [
        "0–2 (w 2) accepted", "2–4 (w 3) accepted", "0–1 (w 4) accepted", "3–4 (w 4) accepted",
        "1–2 (w 5) rejected", "1–3 (w 10) rejected", "3–5 (w 11) accepted",
    ]);
    assert.equal(res.value.totalWeight, 24);
    const findReject = res.steps.find((s) => s.type === "find" && s.edge.from === 1 && s.edge.to === 2);
    const mid = kruskalEdgeRows(findReject, sorted);
    assert.deepEqual(mid.map((r) => r.status), ["accepted", "accepted", "accepted", "accepted", "considering", "waiting", "waiting"]);
    assert.equal(mid[4].current, true);
    assert.equal(mid[4].tag, "▶ considering");
    const rej = kruskalEdgeRows(res.steps.find((s) => s.type === "reject"), sorted);
    assert.equal(rej[4].status, "rejected");
    assert.match(rej[4].tag, /✗/);
    // Component labels after everything: one component labelled 0.
    assert.deepEqual(dsuComponents(res.steps.at(-1).dsu.parent, [0, 1, 2, 3, 4, 5]).groups, [[0, 1, 2, 3, 4, 5]]);
});

test("Kruskal early stop marks the remaining edges 'not needed'", () => {
    const g = Graph.from({ directed: false, weighted: true, vertices: [0, 1, 2],
        edges: [{ from: 0, to: 1, weight: 1 }, { from: 1, to: 2, weight: 2 }, { from: 0, to: 2, weight: 9 }] }).value;
    const res = kruskal(g);
    const rows = kruskalEdgeRows(res.steps.at(-1), res.value.sortedEdges);
    assert.deepEqual(rows.map((r) => r.status), ["accepted", "accepted", "not needed"]);
});

test("200 seeded graphs: view helpers agree with the recorded Kruskal and Prim runs", () => {
    const rand = mulberry32(2727);
    for (let round = 0; round < 200; round++) {
        const g = randomUndirected(rand);
        const vs = g.vertices();
        const k = kruskal(g);
        assert.ok(k.ok, k.error);
        for (const st of k.steps) {
            const rows = kruskalEdgeRows(st, k.value.sortedEdges);
            assert.equal(rows.filter((r) => r.status === "accepted").length, st.treeEdges.length, `round ${round}`);
            assert.equal(rows.filter((r) => r.status === "rejected").length, st.rejected, `round ${round}`);
            assert.equal(dsuComponents(st.dsu.parent, vs).groups.length, st.components, `round ${round}`);
        }
        const finalLabels = dsuComponents(k.steps.at(-1).dsu.parent, vs).label;
        assert.deepEqual(finalLabels, k.value.components, `round ${round}: labels match value.components`);

        const p = prim(g, vs[0]);
        assert.ok(p.ok, p.error);
        for (const st of p.steps) {
            const heap = primHeapSorted(st.heap);
            assert.equal(heap.length, st.heap.length);
            for (let i = 1; i < heap.length; i++) {
                const a = heap[i - 1];
                const b = heap[i];
                assert.ok(a.weight < b.weight || (a.weight === b.weight && (a.vertex < b.vertex || (a.vertex === b.vertex && a.from <= b.from))));
            }
            const rows = primVertexRows(st, vs);
            assert.equal(rows.filter((r) => r.status === "in tree").length, st.visited.length);
            assert.equal(rows.filter((r) => r.status === "waiting").length, Object.keys(st.key).length);
            // Every waiting vertex has exactly one live heap entry, and its key matches.
            for (const r of rows.filter((x) => x.status === "waiting")) {
                const live = st.heap.filter((h) => h.vertex === r.vertex && !h.stale);
                if ((st.type === "pop" || st.type === "accept") && st.edge.to === r.vertex) {
                    // The popped entry already left the heap; the row falls back to the popped edge.
                    assert.equal(live.length, 0);
                    assert.equal(String(st.edge.weight), r.key);
                    assert.equal(String(st.edge.from), r.via);
                    continue;
                }
                assert.equal(live.length, 1, `round ${round}: one live entry for ${r.vertex} (${st.type})`);
                assert.equal(String(live[0].weight), r.key);
                assert.equal(String(live[0].from), r.via);
            }
        }
    }
});

test("Prim sample: rows at the end show the tree parents", () => {
    const res = prim(SAMPLE, 0);
    const rows = primVertexRows(res.steps.at(-1), [0, 1, 2, 3, 4, 5]);
    assert.deepEqual(rows.map((r) => `${r.vertex}:${r.status}:${r.via}`), [
        "0:in tree:— (start)", "1:in tree:0", "2:in tree:0", "3:in tree:4", "4:in tree:2", "5:in tree:3",
    ]);
    assert.equal(res.value.totalWeight, 24);
});
