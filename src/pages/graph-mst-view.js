/**
 * Pure (DOM-free) helpers that turn one recorded MST step (src/algorithms/mst.js) into the
 * view models drawn by graph-page.js. Unit-tested in tests/graph-mst-view.test.js.
 */

/** Edge text, e.g. "0–2 (w 2)". */
export const mstEdgeText = (e) => `${e.from}–${e.to} (w ${e.weight})`;

/**
 * How the step's current edge is drawn.
 * "consider": dashed (being looked at); "accept": joins the tree; "reject": would close a
 * cycle (Kruskal); "skip": both ends already in the tree (Prim); null: no current edge.
 */
export function mstEdgeKind(type) {
    switch (type) {
        case "consider":
        case "find":
        case "pop":
        case "push":
        case "update":
        case "keep":
            return "consider";
        case "accept":
            return "accept";
        case "reject":
            return "reject";
        case "skip":
            return "skip";
        default:
            return null;
    }
}

/** Follows DSU parent pointers to the root for every vertex: { id: root }. */
export function dsuRoots(parent, vertices) {
    const roots = {};
    for (const v of vertices) {
        let x = v;
        for (let i = 0; i <= vertices.length && parent[x] !== x; i++) x = parent[x];
        roots[v] = x;
    }
    return roots;
}

/**
 * Groups vertices into DSU components, each labelled by its smallest member.
 * @returns {{ label: { [id]: number }, groups: number[][] }} groups ordered by smallest member.
 */
export function dsuComponents(parent, vertices) {
    const roots = dsuRoots(parent, vertices);
    const byRoot = new Map();
    for (const v of [...vertices].sort((a, b) => a - b)) {
        if (!byRoot.has(roots[v])) byRoot.set(roots[v], []);
        byRoot.get(roots[v]).push(v);
    }
    const groups = [...byRoot.values()];
    const label = {};
    for (const g of groups) for (const v of g) label[v] = g[0];
    return { label, groups };
}

/**
 * Status of every edge in Kruskal's sorted list at this step.
 * status: "considering" | "accepted" | "rejected" | "not needed" | "waiting".
 * `tag` is the visible text cue (never colour only).
 */
export function kruskalEdgeRows(step, sortedEdges) {
    const inTree = new Set(step.treeEdges.map((e) => `${e.from}-${e.to}`));
    const finishedEarly = step.type === "stop-early" || (step.type === "done" && step.considered < sortedEdges.length);
    return sortedEdges.map((e, i) => {
        let status;
        if (i === step.cursor && (step.type === "consider" || step.type === "find")) status = "considering";
        else if (i < step.considered) status = inTree.has(`${e.from}-${e.to}`) ? "accepted" : "rejected";
        else status = finishedEarly ? "not needed" : "waiting";
        const tag = {
            considering: "▶ considering",
            accepted: "✓ accepted",
            rejected: "✗ rejected (cycle)",
            "not needed": "– not needed",
            waiting: "waiting",
        }[status];
        return { index: i, edge: e, status, tag, current: i === step.cursor };
    });
}

/** Prim heap entries in pop order (weight, vertex, from), stale flags kept. */
export function primHeapSorted(heap) {
    return heap
        .slice()
        .sort((a, b) => a.weight - b.weight || a.vertex - b.vertex || a.from - b.from)
        .map((h) => ({ ...h }));
}

/**
 * Per-vertex Prim rows: in tree (with tree parent), waiting (with key and candidate edge),
 * or not reached yet (key ∞).
 */
export function primVertexRows(step, vertices) {
    const inTree = new Set(step.visited);
    const treeParent = new Map(step.treeEdges.map((e) => [e.to, e.from]));
    const candidate = new Map();
    for (const h of primHeapSorted(step.heap)) {
        if (!h.stale && !candidate.has(h.vertex)) candidate.set(h.vertex, h.from);
    }
    // On a "pop" / "accept" step the popped entry has already left the heap.
    if (step.edge && !inTree.has(step.edge.to) && !candidate.has(step.edge.to)) candidate.set(step.edge.to, step.edge.from);
    return vertices.map((v) => {
        if (inTree.has(v)) {
            return { vertex: v, status: "in tree", key: "—", via: treeParent.has(v) ? String(treeParent.get(v)) : "— (start)" };
        }
        if (Object.hasOwn(step.key, v)) {
            return { vertex: v, status: "waiting", key: String(step.key[v]), via: candidate.has(v) ? String(candidate.get(v)) : "—" };
        }
        return { vertex: v, status: "not reached", key: "∞", via: "—" };
    });
}
