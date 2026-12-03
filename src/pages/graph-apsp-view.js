/**
 * Pure (DOM-free) helpers that turn one recorded Floyd-Warshall step
 * (src/algorithms/floyd-warshall.js) into the view models drawn by graph-page.js.
 * Unit-tested in tests/graph-apsp-view.test.js. Class prefix "gr-apsp-" (all-pairs shortest
 * paths); "fw-" already belongs to the Fenwick tree page.
 */
import { reconstructPath } from "../algorithms/floyd-warshall.js";

/** Matrix cell text: a number, or "∞" for null (no path). */
export const fmtApsp = (d) => (d === null || d === undefined ? "∞" : String(d));

/** Short visible tag per role, and the spoken phrase. */
export const APSP_ROLE_TAG = Object.freeze({ ik: "ik", kj: "kj", ij: "ij" });
const ROLE_SPOKEN = { ik: "i to k half", kj: "k to j half", ij: "current best i to j" };

/** Row / column index of the pivot k inside `vertices`, or -1 when the step has no pivot. */
export function pivotIndex(step) {
    return step.k === null || step.k === undefined ? -1 : step.vertices.indexOf(step.k);
}

/**
 * One distance-matrix cell for this step.
 * @returns {{ value: number | null, text, roles: string[], tag: string, pivot: boolean, improved: boolean,
 *             delta: string, sr: string }}
 *   `roles` in fixed order ik, kj, ij; `tag` is the visible role label ("ik·kj" when a cell
 *   plays two roles); `delta` is "old → new" on the improved cell, "" elsewhere.
 */
export function apspCell(step, r, c) {
    const value = step.dist[r][c];
    const text = fmtApsp(value);
    const roles = ["ik", "kj", "ij"].filter((role) => step.highlight.some((h) => h.row === r && h.col === c && h.role === role));
    const p = pivotIndex(step);
    const pivot = p !== -1 && (r === p || c === p);
    const improved = step.type === "improve" && roles.includes("ij");
    const delta = improved ? `${fmtApsp(step.oldDist)} → ${text}` : "";
    const u = step.vertices[r];
    const v = step.vertices[c];
    const parts = [`dist ${u} to ${v}: ${value === null ? "infinity, no path yet" : value}`];
    if (pivot) parts.push(r === p && c === p ? "pivot row and column" : r === p ? "pivot row" : "pivot column");
    for (const role of roles) parts.push(ROLE_SPOKEN[role]);
    if (improved) parts.push(`just improved from ${step.oldDist === null ? "infinity" : step.oldDist} to ${value}`);
    else if (step.type === "compare" && roles.includes("ij")) parts.push(step.improves ? "will improve" : "kept");
    return { value, text, roles, tag: roles.map((x) => APSP_ROLE_TAG[x]).join("·"), pivot, improved, delta, sr: parts.join(", ") };
}

/** One next-hop cell: the first-hop vertex ID, or "—" when there is no path. */
export function apspNextCell(step, r, c) {
    const hop = step.next[r][c];
    const u = step.vertices[r];
    const v = step.vertices[c];
    return {
        text: hop === null ? "—" : String(hop),
        sr: hop === null ? `next hop ${u} to ${v}: none` : `next hop ${u} to ${v}: ${hop}`,
        changed: step.type === "improve" && step.highlight.some((h) => h.row === r && h.col === c && h.role === "ij"),
    };
}

/**
 * Vertex badges on the graph diagram: "k" for the pivot, "i" / "j" for the pair being
 * compared, joined when one vertex plays several roles (e.g. "i=k").
 * @returns {Map<number, string>}
 */
export function apspVertexRoles(step) {
    const roles = new Map();
    const add = (id, label) => {
        if (id === null || id === undefined) return;
        roles.set(id, roles.has(id) ? `${roles.get(id)}=${label}` : label);
    };
    add(step.i, "i");
    add(step.j, "j");
    add(step.k, "k");
    return roles;
}

/**
 * Index of the step to land on for "Next pivot ▶": the next "pivot" step after `index`; past
 * the last pivot, the next "check" / "done" step. -1 when there is nothing further to jump to.
 */
export function nextPivotIndex(steps, index) {
    let fallback = -1;
    for (let s = index + 1; s < steps.length; s++) {
        const t = steps[s].type;
        if (t === "pivot") return s;
        if (fallback === -1 && (t === "check" || t === "done")) fallback = s;
    }
    return fallback;
}

/**
 * Path u → v from a finished run: vertex list, total weight and one sentence to print / announce.
 * `edges` are consecutive [from, to] pairs for highlighting on the diagram.
 * @returns {{ ok: boolean, path: number[] | null, total: number | null, edges: number[][], text: string }}
 */
export function apspPathSummary(value, u, v) {
    const path = reconstructPath(value, u, v);
    if (!path) {
        const r = value.vertices.indexOf(u);
        const c = value.vertices.indexOf(v);
        const reason = r === -1 || c === -1
            ? `${r === -1 ? u : v} is not in the graph`
            : value.dist[r][c] === null
                ? `${v} cannot be reached from ${u} (distance ∞)`
                : "the route can pass through a negative cycle, so no shortest path exists";
        return { ok: false, path: null, total: null, edges: [], text: `No path from ${u} to ${v}: ${reason}.` };
    }
    const total = value.dist[value.vertices.indexOf(u)][value.vertices.indexOf(v)];
    const edges = path.slice(1).map((to, i) => [path[i], to]);
    const text = u === v
        ? `Path from ${u} to ${v}: ${u} (stay put), total weight ${total}.`
        : `Path from ${u} to ${v}: ${path.join(" → ")}, total weight ${total} (${edges.length} ${edges.length === 1 ? "edge" : "edges"}).`;
    return { ok: true, path, total, edges, text };
}
