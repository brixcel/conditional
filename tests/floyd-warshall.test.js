import { test } from "node:test";
import assert from "node:assert/strict";
import { Graph } from "../src/structures/graph.js";
import { bellmanFord, bellmanFordEdges } from "../src/algorithms/shortest-paths.js";
import { FLOYD_WARSHALL_INFO, floydWarshall, reconstructPath } from "../src/algorithms/floyd-warshall.js";

/* ---------- seeded randomness ---------- */

function mulberry32(seed) {
    return () => {
        seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function pickVertices(rand, n) {
    const pool = Array.from({ length: 12 }, (_, i) => i);
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, n);
}

/**
 * Random input, cycling through 4 kinds:
 *   0: undirected Graph (weighted or unweighted), weights 1..99 / 1
 *   1: directed Graph (weighted or unweighted)
 *   2: directed snapshot with negative edges but no negative cycle (potential trick:
 *      w(u, v) = base + p[u] − p[v] with base ≥ 0, so every cycle sums to Σ base ≥ 0)
 *   3: undirected snapshot with weights 0..9 (an undirected negative edge would itself be a
 *      negative cycle u → v → u, so undirected graphs stay non-negative here)
 */
function randomInput(rand, kind) {
    const n = 1 + Math.floor(rand() * 12);
    const vertices = pickVertices(rand, n);
    const density = [0, 0.1, 0.2, 0.35, 0.5, 0.8, 1][Math.floor(rand() * 7)];
    const directed = kind === 1 || kind === 2;
    const weighted = kind >= 2 || rand() < 0.6;
    const maxW = rand() < 0.5 ? 3 : 99;
    const p = Object.fromEntries(vertices.map((v) => [v, Math.floor(rand() * 21) - 10]));
    const edges = [];
    for (const u of vertices) {
        for (const v of vertices) {
            if (u === v || (!directed && u > v)) continue;
            if (rand() >= density) continue;
            let weight;
            if (kind <= 1) weight = weighted ? 1 + Math.floor(rand() * maxW) : 1;
            else if (kind === 2) weight = Math.floor(rand() * 6) + p[u] - p[v];
            else weight = Math.floor(rand() * 10);
            edges.push({ from: u, to: v, weight });
        }
    }
    if (kind <= 1) {
        const res = Graph.from({
            directed,
            weighted,
            vertices,
            edges: edges.map((e) => (weighted ? e : { from: e.from, to: e.to })),
        });
        assert.ok(res.ok, res.error);
        return res.value;
    }
    return { directed, weighted: true, vertices, edges };
}

function arcWeights(snap) {
    const m = new Map();
    for (const e of snap.edges) {
        m.set(`${e.from}->${e.to}`, e.weight);
        if (!snap.directed) m.set(`${e.to}->${e.from}`, e.weight);
    }
    return m;
}

function bellmanFordFrom(input, s) {
    if (input instanceof Graph) return bellmanFord(input, s);
    return bellmanFordEdges({ directed: input.directed, vertices: input.vertices, edges: input.edges }, s);
}

/** The property check shared by the 300-case test. Returns nothing; throws on mismatch. */
function checkAgainstBellmanFord(input, ctx) {
    const before = JSON.stringify(input instanceof Graph ? input.snapshot() : input);
    const res = floydWarshall(input);
    assert.ok(res.ok, `${ctx}: ${res.error}`);
    const { value } = res;
    assert.equal(value.negativeCycle, false, `${ctx}: no negative cycle expected`);
    const snap = input instanceof Graph ? input.snapshot() : input;
    const W = arcWeights(snap);
    const V = value.vertices;
    assert.deepEqual(V, [...snap.vertices].sort((a, b) => a - b), `${ctx}: vertex order`);
    for (const [r, s] of V.entries()) {
        const bf = bellmanFordFrom(input, s);
        assert.ok(bf.ok, `${ctx}: BF ${bf.error}`);
        assert.equal(bf.value.negativeCycle, false, `${ctx}: BF found a cycle`);
        for (const [c, t] of V.entries()) {
            const expected = bf.value.dist[t] === Infinity ? null : bf.value.dist[t];
            assert.equal(value.dist[r][c], expected, `${ctx}: dist[${s}][${t}]`);
            const path = value.path(s, t);
            if (expected === null) {
                assert.equal(path, null, `${ctx}: path ${s}→${t} should be null`);
                assert.equal(value.next[r][c], null, `${ctx}: next ${s}→${t} should be null`);
                continue;
            }
            assert.ok(Array.isArray(path), `${ctx}: path ${s}→${t} missing`);
            assert.equal(path[0], s);
            assert.equal(path[path.length - 1], t);
            assert.equal(new Set(path).size, path.length, `${ctx}: path ${s}→${t} repeats a vertex`);
            let sum = 0;
            for (let x = 0; x + 1 < path.length; x++) {
                const w = W.get(`${path[x]}->${path[x + 1]}`);
                assert.notEqual(w, undefined, `${ctx}: path ${s}→${t} uses a missing edge`);
                sum += w;
            }
            assert.equal(sum, expected, `${ctx}: path ${s}→${t} weight`);
        }
    }
    assert.equal(JSON.stringify(input instanceof Graph ? input.snapshot() : input), before, `${ctx}: input mutated`);
    return res;
}

/* ---------- registry ---------- */

test("FLOYD_WARSHALL_INFO: pseudocode is lesson-ready and complexity has the shared shape", () => {
    const code = FLOYD_WARSHALL_INFO.pseudocode;
    assert.ok(code.length >= 5 && code.length <= 12, `lines: ${code.length}`);
    for (const line of code) {
        assert.ok([...line].length <= 80, `too long: ${line}`);
        const indent = line.match(/^ */)[0].length;
        assert.equal(indent % 4, 0, `indent not a multiple of 4: ${line}`);
        assert.ok(!line.includes("\t"));
    }
    const c = FLOYD_WARSHALL_INFO.complexity;
    for (const key of ["time", "best", "average", "worst"]) assert.equal(c[key], "O(V³)", key);
    assert.equal(c.space, "O(V²)");
    assert.equal(typeof c.note, "string");
    assert.equal(typeof FLOYD_WARSHALL_INFO.name, "string");
    assert.ok(Object.isFrozen(FLOYD_WARSHALL_INFO) && Object.isFrozen(code));
});

/* ---------- hand-checked examples ---------- */

const SAMPLE = {
    directed: true,
    weighted: true,
    vertices: [0, 1, 2, 3],
    edges: [
        { from: 0, to: 1, weight: 3 },
        { from: 0, to: 3, weight: 7 },
        { from: 1, to: 0, weight: 8 },
        { from: 1, to: 2, weight: 2 },
        { from: 2, to: 0, weight: 5 },
        { from: 2, to: 3, weight: 1 },
        { from: 3, to: 0, weight: 2 },
    ],
};

test("sample directed graph matches the textbook matrix (Graph input)", () => {
    const g = Graph.from(SAMPLE);
    assert.ok(g.ok, g.error);
    const res = floydWarshall(g.value);
    assert.ok(res.ok, res.error);
    assert.deepEqual(res.value.dist, [
        [0, 3, 5, 6],
        [5, 0, 2, 3],
        [3, 6, 0, 1],
        [2, 5, 7, 0],
    ]);
    assert.deepEqual(res.value.path(1, 0), [1, 2, 3, 0]);
    assert.deepEqual(res.value.path(0, 3), [0, 1, 2, 3]);
    assert.deepEqual(res.value.path(2, 2), [2]);
    assert.equal(res.value.negativeCycle, false);
    assert.deepEqual(res.value.negativeCycleVertices, []);
    // Same answer from the plain snapshot.
    assert.deepEqual(floydWarshall(SAMPLE).value.dist, res.value.dist);
    // JSON-safe: no Infinity, functions are non-enumerable.
    assert.deepEqual(JSON.parse(JSON.stringify(res.value)).dist, res.value.dist);
});

test("unweighted edges cost 1, unreachable pairs are null (not Infinity, not -1)", () => {
    const g = Graph.from({ directed: true, weighted: false, vertices: [2, 5, 9], edges: [{ from: 2, to: 5 }, { from: 5, to: 9 }] });
    const res = floydWarshall(g.value);
    assert.deepEqual(res.value.vertices, [2, 5, 9]);
    assert.deepEqual(res.value.dist, [
        [0, 1, 2],
        [null, 0, 1],
        [null, null, 0],
    ]);
    assert.deepEqual(res.value.next, [
        [2, 5, 5],
        [null, 5, 9],
        [null, null, 9],
    ]);
    assert.equal(res.value.path(9, 2), null);
    assert.deepEqual(res.value.path(2, 9), [2, 5, 9]);
    assert.equal(res.value.path(2, 7), null, "vertex not in graph");
    for (const s of res.steps) for (const row of s.dist) for (const x of row) assert.ok(x === null || Number.isFinite(x));
});

test("single vertex, isolated vertices and negative edge without a cycle", () => {
    const one = floydWarshall({ directed: false, vertices: [4], edges: [] });
    assert.ok(one.ok);
    assert.deepEqual(one.value.dist, [[0]]);
    assert.deepEqual(one.value.path(4, 4), [4]);
    assert.deepEqual(one.steps.map((s) => s.type), ["init", "pivot", "compare", "check", "done"]);

    const neg = floydWarshall({
        directed: true,
        vertices: [0, 1, 2],
        edges: [
            { from: 0, to: 1, weight: 4 },
            { from: 0, to: 2, weight: 5 },
            { from: 2, to: 1, weight: -3 },
        ],
    });
    assert.ok(neg.ok);
    assert.deepEqual(neg.value.dist[0], [0, 2, 5]);
    assert.deepEqual(neg.value.path(0, 1), [0, 2, 1]);
    assert.equal(neg.value.negativeCycle, false);
});

test("invalid input is refused with ok:false and no steps", () => {
    for (const bad of [
        null,
        42,
        [],
        { vertices: [] },
        { vertices: [0, 0] },
        { vertices: [0, 1.5] },
        { vertices: [0, 1], edges: [{ from: 0, to: 3, weight: 1 }] },
        { vertices: [0, 1], edges: [{ from: 0, to: 1, weight: Infinity }] },
        { vertices: [0, 1], edges: [{ from: 0, to: 1, weight: 1 }, { from: 1, to: 0, weight: 2 }] },
        { directed: false, vertices: [0], edges: [{ from: 0, to: 0, weight: 1 }] },
        { weighted: false, vertices: [0, 1], edges: [{ from: 0, to: 1, weight: 5 }] },
        { vertices: Array.from({ length: 13 }, (_, i) => i) },
        new Graph(),
    ]) {
        const res = floydWarshall(bad);
        assert.equal(res.ok, false, JSON.stringify(bad));
        assert.equal(typeof res.error, "string");
        assert.deepEqual(res.steps, []);
    }
});

/* ---------- negative cycles ---------- */

test("negative cycle: vertices on it are reported and paths that can reach it are null", () => {
    const res = floydWarshall({
        directed: true,
        vertices: [0, 1, 2, 3, 4],
        edges: [
            { from: 0, to: 1, weight: 1 },
            { from: 1, to: 2, weight: -3 },
            { from: 2, to: 0, weight: 1 },
            { from: 2, to: 3, weight: 1 },
        ],
    });
    assert.ok(res.ok);
    assert.equal(res.value.negativeCycle, true);
    assert.deepEqual(res.value.negativeCycleVertices, [0, 1, 2]);
    assert.equal(res.value.path(0, 3), null);
    assert.equal(res.value.path(1, 1), null);
    assert.deepEqual(res.value.path(3, 3), [3]);
    assert.deepEqual(res.value.path(4, 4), [4]);
    assert.equal(res.value.path(3, 0), null, "unreachable");
    const check = res.steps.find((s) => s.type === "check");
    assert.deepEqual(check.negativeCycleVertices, [0, 1, 2]);
    assert.equal(check.line, 10);
    assert.match(res.steps.at(-1).message, /negative cycle/);
});

test("negative self-loop and undirected negative edge are negative cycles", () => {
    const loop = floydWarshall({ directed: true, vertices: [0, 1], edges: [{ from: 0, to: 0, weight: -1 }, { from: 0, to: 1, weight: 2 }] });
    assert.deepEqual(loop.value.negativeCycleVertices, [0]);
    assert.equal(loop.value.path(0, 1), null);
    assert.equal(loop.steps[0].dist[0][0], -1, "init keeps the negative self-loop on the diagonal");

    const und = floydWarshall({ directed: false, vertices: [0, 1, 2], edges: [{ from: 0, to: 1, weight: -2 }, { from: 1, to: 2, weight: 5 }] });
    assert.equal(und.value.negativeCycle, true);
    const nv = und.value.negativeCycleVertices;
    assert.ok(nv.includes(0) && nv.includes(1), `0 → 1 → 0 costs −4: ${nv}`);
    assert.equal(und.value.path(0, 1), null);
});

test("zero-weight cycle is not a negative cycle; non-negative self-loop is ignored", () => {
    const res = floydWarshall({
        directed: true,
        vertices: [0, 1, 2],
        edges: [
            { from: 0, to: 0, weight: 3 },
            { from: 0, to: 1, weight: 2 },
            { from: 1, to: 2, weight: -1 },
            { from: 2, to: 0, weight: -1 },
        ],
    });
    assert.equal(res.value.negativeCycle, false);
    assert.equal(res.value.dist[0][0], 0);
    assert.deepEqual(res.value.path(1, 0), [1, 2, 0]);
});

test("random directed graphs with negative edges: FW negative-cycle report vs brute force and Bellman-Ford", () => {
    const rand = mulberry32(3302);
    let withCycle = 0;
    for (let round = 0; round < 150; round++) {
        const n = 2 + Math.floor(rand() * 7);
        const vertices = pickVertices(rand, n);
        const edges = [];
        for (const u of vertices) for (const v of vertices) {
            if (u !== v && rand() < 0.3) edges.push({ from: u, to: v, weight: Math.floor(rand() * 9) - 3 });
        }
        const res = floydWarshall({ directed: true, vertices, edges });
        assert.ok(res.ok, res.error);
        const ids = [...vertices].sort((a, b) => a - b);
        const out = new Map(ids.map((v) => [v, []]));
        for (const e of edges) out.get(e.from).push(e);

        // Lower bound: every vertex on a SIMPLE negative cycle (enumerated by DFS, smallest vertex first).
        const lower = new Set();
        for (const s of ids) {
            const walk = (u, sum, path, seen) => {
                for (const { to, weight } of out.get(u)) {
                    if (to === s && sum + weight < 0) path.forEach((x) => lower.add(x));
                    if (to > s && !seen.has(to)) {
                        seen.add(to);
                        path.push(to);
                        walk(to, sum + weight, path, seen);
                        path.pop();
                        seen.delete(to);
                    }
                }
            };
            walk(s, 0, [s], new Set([s]));
        }
        // Upper bound: vertices in the same strongly connected component as such a vertex
        // (every FW value is the weight of a real walk, so dist[i][i] < 0 needs a negative closed walk through i).
        const reach = (a) => {
            const seen = new Set([a]);
            const st = [a];
            while (st.length) for (const { to } of out.get(st.pop())) if (!seen.has(to)) { seen.add(to); st.push(to); }
            return seen;
        };
        const R = new Map(ids.map((v) => [v, reach(v)]));
        const upper = ids.filter((v) => [...lower].some((x) => R.get(v).has(x) && R.get(x).has(v)));

        const got = res.value.negativeCycleVertices;
        assert.equal(res.value.negativeCycle, lower.size > 0, `round ${round}`);
        for (const x of lower) assert.ok(got.includes(x), `round ${round}: ${x} is on a negative cycle`);
        for (const x of got) assert.ok(upper.includes(x), `round ${round}: ${x} is not near a negative cycle`);
        if (lower.size) withCycle++;
        for (const s of ids) {
            const bf = bellmanFordEdges({ directed: true, vertices, edges }, s);
            const reachesCycle = [...lower].some((x) => R.get(s).has(x));
            assert.equal(bf.value.negativeCycle, reachesCycle, `round ${round} src ${s}`);
            for (const t of ids) {
                const p = res.value.path(s, t);
                const affected = [...lower].some((x) => R.get(s).has(x) && R.get(x).has(t));
                if (affected || !R.get(s).has(t)) assert.equal(p, null, `round ${round} ${s}→${t}`);
                else assert.ok(Array.isArray(p), `round ${round} ${s}→${t}`);
            }
        }
    }
    assert.ok(withCycle >= 20 && withCycle <= 130, `negative-cycle rounds: ${withCycle}`);
});

/* ---------- property test ---------- */

test("property: 300 seeded random graphs, all-pairs dist equals Bellman-Ford from every source", () => {
    const rand = mulberry32(3301);
    let negativeEdgeCases = 0;
    for (let round = 0; round < 300; round++) {
        const kind = round % 4;
        const input = randomInput(rand, kind);
        if (!(input instanceof Graph) && input.edges.some((e) => e.weight < 0)) negativeEdgeCases++;
        checkAgainstBellmanFord(input, `round ${round} kind ${kind}`);
    }
    assert.ok(negativeEdgeCases >= 40, `only ${negativeEdgeCases} cases had negative edges`);
});

/* ---------- step invariants ---------- */

test("steps: lines index the registry, snapshots are independent, counters are monotonic", () => {
    const rand = mulberry32(3303);
    const L = FLOYD_WARSHALL_INFO.pseudocode.length;
    const TYPES = new Set(["init", "pivot", "compare", "improve", "check", "done"]);
    for (let round = 0; round < 60; round++) {
        const input = randomInput(rand, round % 4);
        const res = floydWarshall(input);
        const { steps, value } = res;
        const N = value.vertices.length;
        assert.equal(steps[0].type, "init");
        assert.equal(steps.at(-2).type, "check");
        assert.equal(steps.at(-1).type, "done");
        assert.equal(steps.filter((s) => s.type === "pivot").length, N);
        assert.equal(steps.filter((s) => s.type === "compare").length, value.comparisons);
        assert.equal(steps.filter((s) => s.type === "improve").length, value.updates);
        assert.ok(value.comparisons <= N ** 3);
        assert.deepEqual(steps.at(-1).dist, value.dist);
        assert.deepEqual(steps.at(-1).next, value.next);
        // JSON round-trip loses nothing (no Infinity, no functions, no undefined).
        assert.deepEqual(JSON.parse(JSON.stringify(steps)), steps);

        let prevC = 0;
        let prevU = 0;
        let k = null;
        for (const [idx, s] of steps.entries()) {
            assert.ok(TYPES.has(s.type), s.type);
            assert.ok(Number.isInteger(s.line) && s.line >= 1 && s.line <= L, `line ${s.line}`);
            assert.ok(typeof s.message === "string" && s.message.length > 0);
            assert.ok(s.comparisons >= prevC && s.updates >= prevU, "counters monotonic");
            prevC = s.comparisons;
            prevU = s.updates;
            if (s.type === "pivot") k = s.k;
            if (s.type === "compare" || s.type === "improve") {
                assert.equal(s.k, k);
                const roles = s.highlight.map((h) => h.role);
                assert.deepEqual(roles, ["ik", "kj", "ij"]);
                const [ik, kj, ij] = s.highlight;
                assert.equal(value.vertices[ik.row], s.i);
                assert.equal(value.vertices[ik.col], s.k);
                assert.equal(value.vertices[kj.row], s.k);
                assert.equal(value.vertices[kj.col], s.j);
                assert.equal(value.vertices[ij.row], s.i);
                assert.equal(value.vertices[ij.col], s.j);
                // compare step: snapshot is unchanged from the previous step, and both halves finite.
                const d = s.dist;
                assert.ok(d[ik.row][ik.col] !== null && d[kj.row][kj.col] !== null);
                const before = s.type === "compare" ? d : steps[idx - 1].dist;
                assert.equal(s.oldDist, before[ij.row][ij.col], "oldDist is dist[i][j] before the step");
                assert.equal(s.improves, s.type === "improve" ? true : s.viaK < (s.oldDist ?? Infinity));
                if (s.type === "compare") assert.equal(s.comparisons, steps[idx - 1].comparisons + 1);
            }
            if (s.type === "improve") {
                const prev = steps[idx - 1];
                assert.equal(prev.type, "compare");
                assert.equal(prev.improves, true);
                const [ik, , ij] = s.highlight;
                assert.equal(s.dist[ij.row][ij.col], s.viaK);
                assert.equal(s.next[ij.row][ij.col], prev.next[ik.row][ik.col]);
                assert.equal(s.updates, prev.updates + 1);
                // exactly one cell of dist changed
                let changed = 0;
                for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (s.dist[r][c] !== prev.dist[r][c]) changed++;
                assert.equal(changed, 1);
            }
            if (s.type === "compare" && s.improves) assert.equal(steps[idx + 1].type, "improve");
        }
        // No aliasing: every step owns its arrays.
        for (let a = 1; a < steps.length; a++) {
            assert.notEqual(steps[a].dist, steps[a - 1].dist);
            assert.notEqual(steps[a].next, steps[a - 1].next);
            assert.notEqual(steps[a].dist[0], steps[a - 1].dist[0]);
            assert.notEqual(steps[a].next[0], steps[a - 1].next[0]);
            assert.notEqual(steps[a].highlight, steps[a - 1].highlight);
        }
        assert.notEqual(value.dist, steps.at(-1).dist);
        const frozen = JSON.stringify(steps[0]);
        steps.at(-1).dist[0][0] = 12345;
        steps.at(-1).next[0][0] = 12345;
        assert.equal(JSON.stringify(steps[0]), frozen, "mutating one step leaked into another");
        assert.notEqual(value.dist[0][0], 12345, "value aliases the last step");
    }
});

test("counters: a complete non-negative graph does exactly V³ comparisons", () => {
    for (const n of [1, 2, 5, 12]) {
        const vertices = Array.from({ length: n }, (_, i) => i);
        const edges = [];
        for (const u of vertices) for (const v of vertices) if (u < v) edges.push({ from: u, to: v, weight: 1 + ((u * 7 + v * 3) % 9) });
        const g = Graph.from({ directed: false, weighted: true, vertices, edges });
        const res = floydWarshall(g.value);
        assert.equal(res.value.comparisons, n ** 3);
        assert.ok(res.value.updates <= n ** 3);
    }
});

test("reconstructPath works on a JSON round-tripped value", () => {
    const res = floydWarshall(SAMPLE);
    const plain = JSON.parse(JSON.stringify(res.value));
    assert.deepEqual(reconstructPath(plain, 1, 0), [1, 2, 3, 0]);
    assert.equal(reconstructPath(plain, 0, 99), null);
    assert.equal(reconstructPath(null, 0, 1), null);
});
