/**
 * Graph Representation page controller (G10).
 * Pure logic comes from src/structures/graph.js; coordinates from src/core/graph-layout.js;
 * playback from src/core/step-player.js; keyboard binding from src/core/player-keys.js;
 * integer validation from src/core/validate.js.
 * Reuses main.css section 14–16 classes — zero inline styling writes, zero HTML string injection.
 * C23: the Traversal card replays traced BFS / DFS steps from src/algorithms/graph-traversal.js
 * through the same StepPlayer and views (section 17 classes + section 21 "Graph Traversal").
 * C26: the card became "Graph Algorithms" and also replays Dijkstra, Bellman-Ford and
 * topological sort (Kahn / DFS) from src/algorithms/shortest-paths.js (section 22 classes).
 * C27b: Kruskal / Prim from src/algorithms/mst.js (section 23 classes, graph-mst-view.js).
 * C33: Floyd-Warshall from src/algorithms/floyd-warshall.js: V×V distance and next-hop matrices,
 * "Next pivot" jump and a path picker after the run (section 30 classes, graph-apsp-view.js).
 */
import { StepPlayer } from "../core/step-player.js";
import { bindPlayerKeys } from "../core/player-keys.js";
import { parseInteger } from "../core/validate.js";
import { layoutCircle } from "../core/graph-layout.js";
import { Graph, GRAPH_INFO, GRAPH_LIMITS } from "../structures/graph.js";
import { GRAPH_TRAVERSAL_INFO, traceTraversal, parseStartVertex } from "../algorithms/graph-traversal.js";
import {
    SHORTEST_PATHS_INFO,
    TOPO_INFO,
    traceShortestPath,
    topologicalSort,
} from "../algorithms/shortest-paths.js";
import { MST_INFO, traceMst, parseMstStart } from "../algorithms/mst.js";
import {
    mstEdgeText,
    mstEdgeKind,
    dsuComponents,
    kruskalEdgeRows,
    primHeapSorted,
    primVertexRows,
} from "./graph-mst-view.js";
import { FLOYD_WARSHALL_INFO, floydWarshall } from "../algorithms/floyd-warshall.js";
import {
    apspCell,
    apspNextCell,
    apspVertexRoles,
    apspPathSummary,
    nextPivotIndex,
} from "./graph-apsp-view.js";

/**
 * Every option of #travAlgo: which module runs it and which registry entry describes it.
 * `needs`: graph mode the option requires (null = any). `cx`: complexity-table cells
 * [adjacency list, adjacency matrix, extra space] when the registry has no timeList/timeMatrix.
 */
const ALGOS = Object.freeze({
    bfs: { family: "trav", info: GRAPH_TRAVERSAL_INFO.bfs },
    dfsIterative: { family: "trav", info: GRAPH_TRAVERSAL_INFO.dfsIterative },
    dfsRecursive: { family: "trav", info: GRAPH_TRAVERSAL_INFO.dfsRecursive },
    dijkstra: { family: "sp", info: SHORTEST_PATHS_INFO.dijkstra },
    bellmanFord: { family: "sp", info: SHORTEST_PATHS_INFO.bellmanFord },
    floydWarshall: {
        family: "apsp",
        label: "All-pairs shortest paths (Floyd-Warshall)",
        info: FLOYD_WARSHALL_INFO,
        cx: [FLOYD_WARSHALL_INFO.complexity.timeList, FLOYD_WARSHALL_INFO.complexity.timeMatrix, `${FLOYD_WARSHALL_INFO.complexity.space} (dist + next matrices)`],
    },
    topoKahn: { family: "topo", method: "kahn", needs: "directed", label: "Topological sort (Kahn)", info: TOPO_INFO.kahn },
    topoDfs: { family: "topo", method: "dfs", needs: "directed", label: "Topological sort (DFS)", info: TOPO_INFO.dfs },
    kruskal: {
        family: "mst",
        needs: "undirected",
        label: "Minimum spanning tree (Kruskal)",
        info: MST_INFO.kruskal,
        cx: [MST_INFO.kruskal.complexity.sort, "O(V² + E log E) (scan matrix, then sort)", MST_INFO.kruskal.complexity.space],
    },
    prim: {
        family: "mst",
        needs: "undirected",
        label: "Minimum spanning tree (Prim)",
        info: MST_INFO.prim,
        cx: [MST_INFO.prim.complexity.heap, "O(V²) with a key array instead of a heap", MST_INFO.prim.complexity.space],
    },
});
const fmtDist = (d) => (d === Infinity ? "∞" : String(d));

const SVG_NS = "http://www.w3.org/2000/svg";
const NODE_RADIUS = 19;
const LAYOUT_PADDING = 48;

const SAMPLE_VERTICES = [0, 1, 2, 3, 4, 5];
const SAMPLE_EDGES = [
    { from: 0, to: 1, weight: 4 },
    { from: 0, to: 2, weight: 2 },
    { from: 1, to: 2, weight: 5 },
    { from: 1, to: 3, weight: 10 },
    { from: 2, to: 4, weight: 3 },
    { from: 3, to: 4, weight: 4 },
    { from: 3, to: 5, weight: 11 },
];
const SAMPLE_DIRECTED_EXTRA = { from: 2, to: 0, weight: 7 };

const OP_LABELS = {
    addVertex: "Add Vertex",
    removeVertex: "Remove Vertex",
    addEdge: "Add Edge",
    removeEdge: "Remove Edge",
    clear: "Clear",
    build: "Build",
};

const $ = (id) => document.getElementById(id);

const els = {
    directedToggle: $("directedToggle"),
    weightedToggle: $("weightedToggle"),
    modeHint: $("modeHint"),
    vertexForm: $("vertexForm"),
    vertexInput: $("vertexInput"),
    addVertexBtn: $("addVertexBtn"),
    removeVertexBtn: $("removeVertexBtn"),
    edgeForm: $("edgeForm"),
    fromInput: $("fromInput"),
    toInput: $("toInput"),
    weightInput: $("weightInput"),
    addEdgeBtn: $("addEdgeBtn"),
    removeEdgeBtn: $("removeEdgeBtn"),
    sampleBtn: $("sampleBtn"),
    randomBtn: $("randomBtn"),
    clearBtn: $("clearBtn"),
    errorBanner: $("graphError"),
    statusBanner: $("graphStatus"),
    resetBtn: $("resetBtn"),
    stepBackBtn: $("stepBackBtn"),
    playBtn: $("playBtn"),
    playIcon: $("playIcon"),
    playLabel: $("playLabel"),
    stepFwdBtn: $("stepFwdBtn"),
    speed: $("speedSelect"),
    progress: $("progress"),
    counter: $("stepCounter"),
    graphStageLabel: $("graphStageLabel"),
    graphStage: $("graphStage"),
    graphSvg: $("graphSvg"),
    graphSvgTitle: $("graphSvgTitle"),
    graphSvgDesc: $("graphSvgDesc"),
    graphEdgeLayer: $("graphEdgeLayer"),
    graphGhostLayer: $("graphGhostLayer"),
    graphNodeLayer: $("graphNodeLayer"),
    graphEmpty: $("graphEmpty"),
    adjListStage: $("adjListStage"),
    adjList: $("adjList"),
    adjListEmpty: $("adjListEmpty"),
    adjMatrixStage: $("adjMatrixStage"),
    adjMatrix: $("adjMatrix"),
    adjMatrixCaption: $("adjMatrixCaption"),
    adjMatrixHead: $("adjMatrixHead"),
    adjMatrixBody: $("adjMatrixBody"),
    adjMatrixEmpty: $("adjMatrixEmpty"),
    stepMessage: $("stepMessage"),
    codeHeading: $("codeHeading"),
    code: $("pseudocode"),
    statVertices: $("statVertices"),
    statEdges: $("statEdges"),
    statMode: $("statMode"),
    statOperation: $("statOperation"),
    statIntegrity: $("statIntegrity"),
    buildLegend: $("buildLegend"),
    travForm: $("travForm"),
    travAlgo: $("travAlgo"),
    travStart: $("travStart"),
    travAll: $("travAll"),
    travBtn: $("travBtn"),
    travLegend: $("travLegend"),
    spLegend: $("spLegend"),
    topoLegend: $("topoLegend"),
    mstLegend: $("mstLegend"),
    travStatEdgesLabel: $("travStatEdgesLabel"),
    travStatExtraBox: $("travStatExtraBox"),
    travStatExtraLabel: $("travStatExtraLabel"),
    travStatExtra: $("travStatExtra"),
    travHint: $("travHint"),
    travAlgoHint: $("travAlgoHint"),
    travSummary: $("travSummary"),
    travPanel: $("travPanel"),
    travPanelTitle: $("travPanelTitle"),
    travFrontierRow: $("travFrontierRow"),
    travOrderRow: $("travOrderRow"),
    travOrderLabel: $("travOrderLabel"),
    travCallLabel: $("travCallLabel"),
    spTableWrap: $("spTableWrap"),
    spTableCaption: $("spTableCaption"),
    spTableHead: $("spTableHead"),
    spTableBody: $("spTableBody"),
    travStatVisitedLabel: $("travStatVisitedLabel"),
    travStatComponentLabel: $("travStatComponentLabel"),
    travFrontierLabel: $("travFrontierLabel"),
    travFrontier: $("travFrontier"),
    travCallRow: $("travCallRow"),
    travCallStack: $("travCallStack"),
    travOrder: $("travOrder"),
    travStatAlgo: $("travStatAlgo"),
    travStatCurrent: $("travStatCurrent"),
    travStatCurrentLabel: $("travStatCurrentLabel"),
    apspLegend: $("apspLegend"),
    apspNextPivotBtn: $("apspNextPivotBtn"),
    apspWrap: $("apspWrap"),
    apspDistHead: $("apspDistHead"),
    apspDistBody: $("apspDistBody"),
    apspShowNext: $("apspShowNext"),
    apspNextWrap: $("apspNextWrap"),
    apspNextHead: $("apspNextHead"),
    apspNextBody: $("apspNextBody"),
    apspPathForm: $("apspPathForm"),
    apspFrom: $("apspFrom"),
    apspTo: $("apspTo"),
    apspPathBtn: $("apspPathBtn"),
    apspPathHint: $("apspPathHint"),
    apspPathResult: $("apspPathResult"),
    travStatVisited: $("travStatVisited"),
    travStatEdges: $("travStatEdges"),
    travStatComponent: $("travStatComponent"),
};

const LIVE_BASE_CLASS = "alert-banner alert-live bst-live";

const reducedMotionQuery = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;

function prefersReducedMotion() {
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
}

let graph = new Graph({ directed: false, weighted: false });
let currentCodeKey = "";
let lastRenderedStep = null;
let notifyTimerId = 0;

let announceReady = false;
let liveReady = false;
let loadingSteps = false;
let userStep = false;
let autoPlaying = false;
let userInitiatedPlay = false;

// Pooled SVG, Adjacency List, and Adjacency Matrix elements to avoid per-frame DOM teardown.
const edgePool = [];
const nodePool = [];
let ghostEdgePool = null;
const adjRowPool = [];
let lastMatrixIdsKey = "";
let matrixColHeaders = [];
let matrixBodyGrid = []; // [{ rowHdr, cells: [{ td, vis, sr }] }]

// Floyd-Warshall (C33): result of the loaded run, pooled matrix cells, and the path chosen in
// the picker. `apspPath.step` pins the overlay to the "done" step it was chosen on.
let apspRun = null; // { value, steps }
let apspIdsKey = "";
let apspDistGrid = null; // { colHdrs, rows: [{ rowHdr, cells: [{ td, val, tag, delta, sr }] }] }
let apspNextGrid = null;
let apspPath = null; // { step, path, edges }

const player = new StepPlayer({ onStep: render, baseDelay: 750 });
player.setSpeed(Number(els.speed.value) || 1);

const byUser = (fn) => (...args) => {
    userStep = true;
    try {
        return fn(...args);
    } finally {
        userStep = false;
    }
};

function sidebarOpen() {
    const sidebar = $("sideNavbar");
    return Boolean(sidebar && sidebar.classList.contains("active"));
}

function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
    }
    return el;
}

function modeLabel(directed, weighted) {
    return `${directed ? "Directed" : "Undirected"} · ${weighted ? "Weighted" : "Unweighted"}`;
}

function modeProse(directed, weighted) {
    return `${directed ? "directed" : "undirected"}, ${weighted ? "weighted" : "unweighted"}`;
}

function setFieldValidity(input, isInvalid) {
    input.setAttribute("aria-invalid", isInvalid ? "true" : "false");
    if (isInvalid) {
        input.setAttribute("aria-describedby", "graphError");
    } else {
        input.removeAttribute("aria-describedby");
    }
}

function clearAllFieldValidity() {
    setFieldValidity(els.vertexInput, false);
    setFieldValidity(els.fromInput, false);
    setFieldValidity(els.toInput, false);
    setFieldValidity(els.weightInput, false);
}

function clearBanner(el) {
    el.textContent = "";
    el.className = LIVE_BASE_CLASS;
}

/**
 * Displays inline feedback without double screen-reader announcements:
 * - Errors render inside `#graphError` (which has role="alert" in HTML).
 * - Info/success/warning render visually inside `#graphStatus` and announce via `DSA_UI.announce`.
 */
function notify(msg, type = "info", invalidField = null) {
    if (notifyTimerId) {
        clearTimeout(notifyTimerId);
        notifyTimerId = 0;
    }

    setFieldValidity(els.vertexInput, invalidField === "vertex");
    setFieldValidity(els.fromInput, invalidField === "from");
    setFieldValidity(els.toInput, invalidField === "to");
    setFieldValidity(els.weightInput, invalidField === "weight");

    if (!msg) {
        clearBanner(els.errorBanner);
        clearBanner(els.statusBanner);
        if (announceReady) window.DSA_UI?.announce?.("", "polite");
        return;
    }

    const isError = type === "error";
    if (isError) {
        clearBanner(els.statusBanner);
        if (announceReady) window.DSA_UI?.announce?.("", "polite");
        const repeated = els.errorBanner.textContent === msg;
        els.errorBanner.className = `${LIVE_BASE_CLASS} alert-error`;
        if (repeated) {
            els.errorBanner.textContent = "";
            notifyTimerId = setTimeout(() => {
                notifyTimerId = 0;
                els.errorBanner.textContent = msg;
            }, 60);
        } else {
            els.errorBanner.textContent = msg;
        }
        return;
    }

    clearBanner(els.errorBanner);
    els.statusBanner.className = `${LIVE_BASE_CLASS} alert-${type}`;
    els.statusBanner.textContent = msg;
    if (announceReady) {
        window.DSA_UI?.announce?.(msg, "polite");
    }
}

function syncModeInputs() {
    const weighted = els.weightedToggle.checked;
    const directed = els.directedToggle.checked;
    els.weightInput.disabled = !weighted;
    if (!weighted) {
        setFieldValidity(els.weightInput, false);
    }
    const dirNote = directed
        ? "Directed edges are one-way (u → v)."
        : "Undirected edges are symmetric (u — v).";
    const wtNote = weighted
        ? "Weights (1–99) are required."
        : "Weights are disabled in unweighted mode.";
    els.modeHint.textContent = `${dirNote} ${wtNote}`;
    syncTraversalInputs();
}

/* ---------- Pure snapshot derivations (single source of truth per frame) ---------- */

function snapshotToAdjacencyList(snap) {
    const byId = new Map();
    for (const id of snap.vertices) {
        byId.set(id, []);
    }
    for (const { from, to, weight } of snap.edges) {
        if (byId.has(from) && byId.has(to)) {
            byId.get(from).push({ to, weight });
            if (!snap.directed) {
                byId.get(to).push({ to: from, weight });
            }
        }
    }
    for (const list of byId.values()) {
        list.sort((a, b) => a.to - b.to);
    }
    return snap.vertices.map((id) => ({
        id,
        neighbors: byId.get(id) ?? [],
    }));
}

function snapshotToAdjacencyMatrix(snap) {
    const ids = snap.vertices;
    const n = ids.length;
    const indexOf = new Map(ids.map((id, idx) => [id, idx]));
    const matrix = Array.from({ length: n }, () => new Array(n).fill(null));

    for (const { from, to, weight } of snap.edges) {
        const i = indexOf.get(from);
        const j = indexOf.get(to);
        if (i === undefined || j === undefined) continue;
        matrix[i][j] = weight;
        if (!snap.directed) {
            matrix[j][i] = weight;
        }
    }

    return { ids, matrix };
}

function snapshotIntegrityError(snap, adjList, matrixData) {
    const ids = snap.vertices;
    if (ids.length > GRAPH_LIMITS.maxVertices) {
        return `vertex count ${ids.length} exceeds ${GRAPH_LIMITS.maxVertices}`;
    }
    const idSet = new Set();
    for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        if (!Number.isInteger(id) || id < GRAPH_LIMITS.minId || id > GRAPH_LIMITS.maxId) {
            return `invalid vertex ${id}`;
        }
        if (i > 0 && id <= ids[i - 1]) {
            return `vertices out of order at ${id}`;
        }
        idSet.add(id);
    }

    const seenEdges = new Set();
    for (const e of snap.edges) {
        if (!idSet.has(e.from) || !idSet.has(e.to)) {
            return `dangling edge (${e.from}, ${e.to})`;
        }
        if (e.from === e.to) {
            return `self-loop at ${e.from}`;
        }
        const key = snap.directed
            ? `${e.from}->${e.to}`
            : `${Math.min(e.from, e.to)}--${Math.max(e.from, e.to)}`;
        if (seenEdges.has(key)) {
            return `duplicate edge ${key}`;
        }
        seenEdges.add(key);

        if (snap.weighted) {
            if (!Number.isInteger(e.weight) || e.weight < GRAPH_LIMITS.minWeight || e.weight > GRAPH_LIMITS.maxWeight) {
                return `invalid weight ${e.weight}`;
            }
        } else if (e.weight !== 1) {
            return `unweighted edge weight ${e.weight}`;
        }
    }

    const { matrix } = matrixData;
    for (let i = 0; i < ids.length; i++) {
        if (matrix[i][i] !== null) return `non-null diagonal at ${ids[i]}`;
        const row = adjList[i].neighbors;
        for (let k = 1; k < row.length; k++) {
            if (row[k].to <= row[k - 1].to) return `unsorted neighbors at ${ids[i]}`;
        }
        if (!snap.directed) {
            for (let j = i + 1; j < ids.length; j++) {
                if (matrix[i][j] !== matrix[j][i]) {
                    return `matrix asymmetry (${ids[i]}, ${ids[j]})`;
                }
            }
        }
    }

    return null;
}

/* ---------- Algorithm frame state (derived from one recorded algorithm step) ---------- */

// Traversal step types whose `edge` is the edge currently being checked from `edge.from`.
const EDGE_CHECK_TYPES = new Set(["discover", "enqueue", "push", "skip-visited", "tree-edge"]);

function addEdgeKey(set, from, to, directed) {
    set.add(`${from}->${to}`);
    if (!directed) set.add(`${to}->${from}`);
}

/**
 * Returns null for graph-editing steps; otherwise the per-frame highlight sets shared by the
 * three views. `badge` is the short text drawn under each vertex; `notes` is spoken text.
 */
function traversalState(step) {
    if (!step.traversal) return null;
    const directed = step.snapshot.directed;
    const family = step.family ?? "trav";
    const frame = {
        kind: step.kind,
        family,
        current: step.vertex ?? null,
        // Floyd-Warshall steps carry no edge; travEdgeState needs null, not undefined.
        edge: step.edge ?? null,
        relaxed: false,
        edgeKind: null,
        endpoints: new Set(),
        frontier: new Set(),
        visited: new Set(),
        orderIndex: new Map(),
        treeKeys: new Set(),
        removedKeys: new Set(),
        cycleKeys: new Set(),
        cycleVertices: new Set(),
        badge: new Map(),
        notes: new Map(),
    };
    const note = (id, text) => {
        if (!frame.notes.has(id)) frame.notes.set(id, []);
        frame.notes.get(id).push(text);
    };
    for (const e of step.treeEdges ?? []) addEdgeKey(frame.treeKeys, e.from, e.to, directed);
    if (step.cycle) {
        step.cycle.forEach((v, i) => {
            frame.cycleVertices.add(v);
            addEdgeKey(frame.cycleKeys, v, step.cycle[(i + 1) % step.cycle.length], directed);
        });
    }

    if (family === "trav") {
        const checking = EDGE_CHECK_TYPES.has(step.type) && step.edge !== null;
        frame.current = checking ? step.edge.from : step.vertex;
        frame.frontier = new Set(step.frontier);
        frame.visited = new Set(step.visited);
        frame.orderIndex = new Map(step.order.map((v, i) => [v, i + 1]));
        const word = travFrontierWord(step.kind);
        for (const id of step.snapshot.vertices) {
            if (frame.orderIndex.has(id)) {
                frame.badge.set(id, `#${frame.orderIndex.get(id)}`);
                note(id, `visited #${frame.orderIndex.get(id)}`);
            } else if (frame.visited.has(id)) {
                note(id, "marked visited");
            }
            if (frame.frontier.has(id)) {
                if (!frame.badge.has(id)) frame.badge.set(id, word);
                note(id, word);
            }
        }
    } else if (family === "sp") {
        frame.current = step.edge ? step.edge.from : step.vertex;
        frame.relaxed = step.type === "relax";
        const isDijkstra = step.kind === "dijkstra";
        frame.frontier = new Set(step.pq.filter((e) => !e.stale).map((e) => e.vertex));
        frame.visited = isDijkstra
            ? new Set(step.settled)
            : new Set(step.snapshot.vertices.filter((v) => step.dist[v] !== Infinity));
        for (const id of step.snapshot.vertices) {
            frame.badge.set(id, `d=${fmtDist(step.dist[id])}`);
            note(id, `distance ${step.dist[id] === Infinity ? "infinity" : step.dist[id]}`);
            if (frame.visited.has(id)) note(id, isDijkstra ? "settled" : "reached");
            if (frame.frontier.has(id)) note(id, "in priority queue");
        }
    } else if (family === "apsp") {
        // Pivot k gets the halo; i and j are drawn as endpoints. No edge is "checked": the
        // comparison is between matrix cells, which may not be single edges at all.
        frame.current = step.k ?? null;
        for (const id of [step.i, step.j]) if (id !== null && id !== undefined) frame.endpoints.add(id);
        for (const [id, label] of apspVertexRoles(step)) {
            frame.badge.set(id, label);
            note(id, label.split("=").map((r) => (r === "k" ? "pivot k" : `vertex ${r}`)).join(" and "));
        }
        if (apspPath && apspPath.step === step) {
            for (const [from, to] of apspPath.edges) addEdgeKey(frame.treeKeys, from, to, directed);
            apspPath.path.forEach((id, n) => {
                frame.visited.add(id);
                frame.badge.set(id, `path #${n + 1}`);
                note(id, `stop ${n + 1} on the chosen path`);
            });
        }
    } else if (family === "mst") {
        frame.edgeKind = mstEdgeKind(step.type);
        frame.current = step.edge ? null : step.vertex;
        if (step.edge && frame.edgeKind) {
            frame.endpoints.add(step.edge.from);
            frame.endpoints.add(step.edge.to);
        }
        if (step.kind === "kruskal") {
            // Edges already rejected earlier stay drawn thin dotted (skipped for good).
            for (const r of kruskalEdgeRows(step, step.sortedEdges)) {
                if (r.status === "rejected" && !r.current) addEdgeKey(frame.removedKeys, r.edge.from, r.edge.to, false);
            }
            const { label } = dsuComponents(step.dsu.parent, step.snapshot.vertices);
            for (const id of step.snapshot.vertices) {
                frame.badge.set(id, `set ${label[id]}`);
                note(id, `in the set of ${label[id]}`);
                if (step.roots && (id === step.roots.u || id === step.roots.v)) note(id, "root found by find");
            }
        } else {
            frame.visited = new Set(step.visited);
            frame.frontier = new Set(Object.keys(step.key).map(Number));
            for (const id of step.snapshot.vertices) {
                if (frame.visited.has(id)) {
                    frame.badge.set(id, "tree");
                    note(id, "in the tree");
                } else if (frame.frontier.has(id)) {
                    frame.badge.set(id, `key=${step.key[id]}`);
                    note(id, `waiting, key ${step.key[id]}`);
                } else {
                    frame.badge.set(id, "key=∞");
                    note(id, "not reached, key infinity");
                }
            }
        }
        for (const id of frame.endpoints) note(id, "end of the current edge");
    } else {
        frame.current = step.edge ? step.edge.from : step.vertex;
        frame.orderIndex = new Map(step.order.map((v, i) => [v, i + 1]));
        if (step.kind === "topoKahn") {
            frame.frontier = new Set(step.ready);
            for (const e of step.removedEdges) addEdgeKey(frame.removedKeys, e.from, e.to, directed);
            for (const id of step.snapshot.vertices) {
                if (step.status[id] === "output") {
                    frame.visited.add(id);
                    frame.badge.set(id, `#${frame.orderIndex.get(id)}`);
                    note(id, `output #${frame.orderIndex.get(id)}`);
                } else if (step.inDegree) {
                    frame.badge.set(id, `in=${step.inDegree[id]}`);
                    note(id, `in-degree ${step.inDegree[id]}`);
                }
                if (frame.frontier.has(id)) note(id, "ready");
            }
        } else {
            frame.frontier = new Set(step.callStack);
            const postIndex = new Map(step.postOrder.map((v, i) => [v, i + 1]));
            for (const id of step.snapshot.vertices) {
                if (step.status[id] === "finished") {
                    frame.visited.add(id);
                    frame.badge.set(id, `fin #${postIndex.get(id)}`);
                    note(id, `finished #${postIndex.get(id)}`);
                } else if (step.status[id] === "active") {
                    frame.badge.set(id, "active");
                    note(id, "active, on the call stack");
                }
            }
        }
    }
    for (const id of frame.cycleVertices) {
        frame.badge.set(id, "cycle");
        note(id, "on the cycle");
    }
    if (frame.current !== null) note(frame.current, "current");
    return frame;
}

function travFrontierWord(kind) {
    return kind === "bfs" ? "queued" : kind === "dfsIterative" ? "on stack" : "on call stack";
}

/** Classes + screen-reader suffix for a vertex during an algorithm frame. */
function travVertexState(trav, id) {
    const classes = [];
    if (trav.visited.has(id)) classes.push("gr-trav-visited");
    if (trav.frontier.has(id)) classes.push("gr-trav-frontier");
    if (id === trav.current || trav.endpoints.has(id)) classes.push("gr-trav-current");
    if (trav.cycleVertices.has(id)) classes.push("gr-sp-cycle-vertex");
    const notes = trav.notes.get(id) ?? [];
    return { classes, note: notes.length ? ` (${notes.join(", ")})` : "" };
}

function travEdgeState(trav, u, v, directed) {
    const key = `${u}->${v}`;
    const isTree = trav.treeKeys.has(key);
    const e = trav.edge;
    const isCheck = e !== null && ((e.from === u && e.to === v) || (!directed && e.from === v && e.to === u));
    return {
        isTree,
        isCheck,
        isRelax: isCheck && (trav.relaxed || trav.edgeKind === "accept"),
        isReject: isCheck && trav.edgeKind === "reject",
        isSkip: isCheck && trav.edgeKind === "skip",
        isRemoved: trav.removedKeys.has(key),
        isCycle: trav.cycleKeys.has(key),
    };
}

/** Spoken suffix for an edge in the list / matrix views. */
function travEdgeNote(trav, st) {
    let s = "";
    const mst = trav.family === "mst";
    if (st.isTree) {
        s += trav.family === "sp" ? ", shortest-path tree edge"
            : trav.family === "apsp" ? ", on the chosen path"
                : mst ? ", MST edge" : ", tree edge";
    }
    if (st.isRemoved) s += mst ? ", rejected earlier" : ", removed";
    if (st.isCycle) s += ", on the cycle";
    if (st.isCheck) {
        if (st.isReject) s += ", rejected: would form a cycle";
        else if (st.isSkip) s += ", skipped: both ends already in the tree";
        else if (st.isRelax) s += mst ? ", just accepted" : ", just relaxed";
        else s += mst ? ", being considered" : ", being checked";
    }
    return s;
}

/* ---------- View 1: Inline SVG Graph (pooled nodes & edges) ---------- */

function createPooledEdge(parentLayer) {
    const group = svgEl("g", { class: "gr-edge-group" });
    const pathEl = svgEl("path", { class: "hp-edge gr-edge" });
    const weightEl = svgEl("text", { class: "gr-edge-weight gr-hidden" });
    group.append(pathEl, weightEl);
    parentLayer.append(group);
    return { group, pathEl, weightEl };
}

function createPooledNode(parentLayer) {
    const group = svgEl("g", { class: "hp-node gr-node" });
    const haloEl = svgEl("circle", { class: "gr-trav-halo gr-hidden", r: NODE_RADIUS + 6 });
    const circleEl = svgEl("circle", { class: "hp-node-circle gr-node-circle", r: NODE_RADIUS });
    const valueEl = svgEl("text", { class: "hp-node-value gr-node-value" });
    const badgeEl = svgEl("text", { class: "gr-trav-badge gr-hidden" });
    group.append(haloEl, circleEl, valueEl, badgeEl);
    parentLayer.append(group);
    return { group, haloEl, circleEl, valueEl, badgeEl };
}

function ensureEdgePool(count) {
    while (edgePool.length < count) {
        edgePool.push(createPooledEdge(els.graphEdgeLayer));
    }
}

function ensureNodePool(count) {
    while (nodePool.length < count) {
        nodePool.push(createPooledNode(els.graphNodeLayer));
    }
}

function ensureGhostEdge() {
    if (!ghostEdgePool) {
        ghostEdgePool = createPooledEdge(els.graphGhostLayer);
        ghostEdgePool.group.setAttribute("class", "gr-edge-group gr-hidden");
    }
    return ghostEdgePool;
}

function computeEdgeGeometry(p1, p2, { directed, curved }) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const endTrim = directed ? NODE_RADIUS + 3 : NODE_RADIUS;

    if (!curved) {
        const sx = p1.x + ux * NODE_RADIUS;
        const sy = p1.y + uy * NODE_RADIUS;
        const ex = p2.x - ux * endTrim;
        const ey = p2.y - uy * endTrim;
        return {
            d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`,
            mx: (sx + ex) / 2,
            my: (sy + ey) / 2,
        };
    }

    // Perpendicular normal: opposite direction for reverse edge (to -> from), so mutual edges bow apart.
    const nx = -uy;
    const ny = ux;
    const offset = Math.min(34, Math.max(20, dist * 0.16));
    const cx = (p1.x + p2.x) / 2 + nx * offset;
    const cy = (p1.y + p2.y) / 2 + ny * offset;

    const t1x = cx - p1.x;
    const t1y = cy - p1.y;
    const t1d = Math.hypot(t1x, t1y) || 1;
    const sx = p1.x + (t1x / t1d) * NODE_RADIUS;
    const sy = p1.y + (t1y / t1d) * NODE_RADIUS;

    const t2x = p2.x - cx;
    const t2y = p2.y - cy;
    const t2d = Math.hypot(t2x, t2y) || 1;
    const ex = p2.x - (t2x / t2d) * endTrim;
    const ey = p2.y - (t2y / t2d) * endTrim;

    // Quadratic Bézier midpoint at t = 0.5.
    const mx = 0.25 * sx + 0.5 * cx + 0.25 * ex;
    const my = 0.25 * sy + 0.5 * cy + 0.25 * ey;

    return {
        d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
        mx,
        my,
    };
}

function edgeMatchesStep(edge, stepEdge, directed) {
    if (!stepEdge) return false;
    if (edge.from === stepEdge.from && edge.to === stepEdge.to) return true;
    if (!directed && edge.from === stepEdge.to && edge.to === stepEdge.from) return true;
    return false;
}

function renderSvgGraph(step) {
    const snap = step.snapshot;
    const n = snap.vertices.length;
    const eCount = snap.edges.length;

    els.graphStageLabel.textContent = `View 1 — Graph (${modeLabel(snap.directed, snap.weighted)})`;

    if (n === 0) {
        els.graphSvg.classList.add("gr-hidden");
        els.graphEmpty.classList.remove("gr-hidden");
        els.graphSvgTitle.textContent = "Empty graph";
        els.graphSvgDesc.textContent = step.message;
        return;
    }

    els.graphSvg.classList.remove("gr-hidden");
    els.graphEmpty.classList.add("gr-hidden");

    const radius = n <= 2 ? 75 : n <= 4 ? 115 : 145;
    const layout = layoutCircle(snap.vertices, { radius, padding: LAYOUT_PADDING });
    els.graphSvg.setAttribute("width", String(layout.width));
    els.graphSvg.setAttribute("height", String(layout.height));
    els.graphSvg.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);

    const edgeSummary = snap.edges
        .map((e) => `${e.from}${snap.directed ? "→" : "—"}${e.to}${snap.weighted ? `(${e.weight})` : ""}`)
        .join(", ");
    els.graphSvgTitle.textContent =
        `${snap.directed ? "Directed" : "Undirected"} ${snap.weighted ? "weighted" : "unweighted"} graph ` +
        `with ${n} ${n === 1 ? "vertex" : "vertices"} and ${eCount} ${eCount === 1 ? "edge" : "edges"}`;
    els.graphSvgDesc.textContent =
        `${step.message} Vertices: ${snap.vertices.join(", ")}. ` +
        `${eCount > 0 ? `Edges: ${edgeSummary}.` : "No edges."}`;

    const trav = traversalState(step);
    const posById = new Map(layout.nodes.map((nd) => [nd.id, nd]));
    const edgeKeySet = new Set(snap.edges.map((e) => `${e.from}->${e.to}`));

    // Render live edges via pooled SVG groups.
    ensureEdgePool(eCount);
    for (let i = 0; i < eCount; i++) {
        const edge = snap.edges[i];
        const entry = edgePool[i];
        const p1 = posById.get(edge.from);
        const p2 = posById.get(edge.to);
        if (!p1 || !p2) {
            entry.group.setAttribute("class", "gr-edge-group gr-hidden");
            continue;
        }

        const hasReverse = snap.directed && edgeKeySet.has(`${edge.to}->${edge.from}`);
        const geom = computeEdgeGeometry(p1, p2, {
            directed: snap.directed,
            curved: hasReverse,
        });

        const isAdded = step.type === "add-edge" && edgeMatchesStep(edge, step.edge, snap.directed);

        let edgeClass = isAdded ? "hp-edge gr-edge gr-state-add" : "hp-edge gr-edge";
        let marker = isAdded ? "url(#gr-arrow-add)" : "url(#gr-arrow-default)";
        if (trav) {
            const { isTree, isCheck, isRemoved, isCycle, isReject, isSkip } = travEdgeState(trav, edge.from, edge.to, snap.directed);
            edgeClass = "hp-edge gr-edge";
            if (isTree) {
                edgeClass += " gr-trav-tree";
                marker = "url(#gr-arrow-add)";
            }
            if (isRemoved && !isCheck) edgeClass += " gr-sp-removed";
            if (isCycle) {
                edgeClass += " gr-sp-cycle";
                marker = "url(#gr-arrow-remove)";
            }
            if (isReject) {
                edgeClass += " gr-mst-reject";
            } else if (isSkip) {
                edgeClass += " gr-mst-skip";
            } else if (isCheck) {
                edgeClass += isTree ? " gr-trav-active" : " gr-trav-check";
                if (!isTree) marker = "url(#gr-arrow-compare)";
            }
        }

        entry.group.setAttribute("class", "gr-edge-group");
        entry.pathEl.setAttribute("d", geom.d);
        entry.pathEl.setAttribute("class", edgeClass);

        if (snap.directed) {
            entry.pathEl.setAttribute("marker-end", marker);
        } else {
            entry.pathEl.removeAttribute("marker-end");
        }

        if (snap.weighted) {
            entry.weightEl.setAttribute("x", geom.mx.toFixed(1));
            entry.weightEl.setAttribute("y", geom.my.toFixed(1));
            entry.weightEl.setAttribute(
                "class",
                isAdded ? "gr-edge-weight gr-state-add" : "gr-edge-weight",
            );
            entry.weightEl.textContent = String(edge.weight);
        } else {
            entry.weightEl.setAttribute("class", "gr-edge-weight gr-hidden");
            entry.weightEl.textContent = "";
        }
    }
    for (let i = eCount; i < edgePool.length; i++) {
        edgePool[i].group.setAttribute("class", "gr-edge-group gr-hidden");
    }

    // Render crisp ghost indicator for a just-removed edge (whose endpoints are still in the snapshot).
    const ghost = ensureGhostEdge();
    if (
        step.type === "remove-edge" &&
        step.edge &&
        posById.has(step.edge.from) &&
        posById.has(step.edge.to)
    ) {
        const p1 = posById.get(step.edge.from);
        const p2 = posById.get(step.edge.to);
        const reverseExists = snap.directed && edgeKeySet.has(`${step.edge.to}->${step.edge.from}`);
        const geom = computeEdgeGeometry(p1, p2, {
            directed: snap.directed,
            curved: reverseExists,
        });

        ghost.group.setAttribute("class", "gr-edge-group");
        ghost.pathEl.setAttribute("d", geom.d);
        ghost.pathEl.setAttribute("class", "hp-edge gr-edge gr-edge-ghost");
        if (snap.directed) {
            ghost.pathEl.setAttribute("marker-end", "url(#gr-arrow-remove)");
        } else {
            ghost.pathEl.removeAttribute("marker-end");
        }

        if (snap.weighted) {
            ghost.weightEl.setAttribute("x", geom.mx.toFixed(1));
            ghost.weightEl.setAttribute("y", geom.my.toFixed(1));
            ghost.weightEl.setAttribute("class", "gr-edge-weight gr-state-remove");
            ghost.weightEl.textContent = String(step.edge.weight);
        } else {
            ghost.weightEl.setAttribute("class", "gr-edge-weight gr-hidden");
            ghost.weightEl.textContent = "";
        }
    } else {
        ghost.group.setAttribute("class", "gr-edge-group gr-hidden");
    }

    // Render vertices via pooled SVG node groups.
    const activeSet = new Set(Array.isArray(step.vertexIds) ? step.vertexIds : []);
    ensureNodePool(n);
    for (let i = 0; i < n; i++) {
        const pos = layout.nodes[i];
        const entry = nodePool[i];
        const id = pos.id;
        const isActive = activeSet.has(id);

        const nodeClasses = ["hp-node", "gr-node"];
        if (isActive && step.type === "add-vertex") {
            nodeClasses.push("gr-state-add");
        } else if (isActive && step.type === "add-edge") {
            nodeClasses.push("gr-state-endpoint");
        } else if (isActive && step.type === "remove-edge") {
            nodeClasses.push("gr-state-remove");
        }

        let badge = "";
        if (trav) {
            nodeClasses.push(...travVertexState(trav, id).classes);
            badge = trav.badge.get(id) ?? "";
        }
        entry.haloEl.setAttribute("class", trav && id === trav.current ? "gr-trav-halo" : "gr-trav-halo gr-hidden");
        entry.haloEl.setAttribute("cx", pos.x.toFixed(1));
        entry.haloEl.setAttribute("cy", pos.y.toFixed(1));
        entry.badgeEl.setAttribute("class", badge ? "gr-trav-badge" : "gr-trav-badge gr-hidden");
        entry.badgeEl.setAttribute("x", pos.x.toFixed(1));
        entry.badgeEl.setAttribute("y", (pos.y + NODE_RADIUS + 13).toFixed(1));
        entry.badgeEl.textContent = badge;

        entry.group.setAttribute("class", nodeClasses.join(" "));
        entry.circleEl.setAttribute("cx", pos.x.toFixed(1));
        entry.circleEl.setAttribute("cy", pos.y.toFixed(1));
        entry.valueEl.setAttribute("x", pos.x.toFixed(1));
        entry.valueEl.setAttribute("y", pos.y.toFixed(1));
        entry.valueEl.textContent = String(id);
    }
    for (let i = n; i < nodePool.length; i++) {
        nodePool[i].group.setAttribute("class", "hp-node gr-node gr-hidden");
    }
}

/* ---------- View 2: Adjacency List (Pooled) ---------- */

function ensureAdjRowPool(count) {
    while (adjRowPool.length < count) {
        const li = document.createElement("li");
        li.className = "gr-adj-row gr-hidden";

        const badge = document.createElement("span");
        badge.className = "gr-adj-vertex mono";
        const badgeVis = document.createElement("span");
        badgeVis.setAttribute("aria-hidden", "true");
        const badgeSr = document.createElement("span");
        badgeSr.className = "visually-hidden";
        badge.append(badgeVis, badgeSr);

        const arrow = document.createElement("span");
        arrow.className = "gr-adj-arrow";
        arrow.setAttribute("aria-hidden", "true");
        arrow.textContent = "→";

        const ul = document.createElement("ul");
        ul.className = "gr-adj-neighbors";
        ul.setAttribute("role", "list");

        const emptyLi = document.createElement("li");
        emptyLi.className = "gr-adj-empty-item gr-hidden";
        const emptyVis = document.createElement("span");
        emptyVis.setAttribute("aria-hidden", "true");
        const emptySr = document.createElement("span");
        emptySr.className = "visually-hidden";
        emptyLi.append(emptyVis, emptySr);
        ul.append(emptyLi);

        li.append(badge, arrow, ul);
        els.adjList.append(li);
        adjRowPool.push({ li, badge, badgeVis, badgeSr, ul, emptyLi, emptyVis, emptySr, chipPool: [] });
    }
}

function ensureAdjChipPool(row, count) {
    while (row.chipPool.length < count) {
        const chip = document.createElement("li");
        chip.className = "gr-adj-chip mono gr-hidden";

        const vis = document.createElement("span");
        vis.setAttribute("aria-hidden", "true");
        const toSpan = document.createElement("span");
        const wtSpan = document.createElement("span");
        wtSpan.className = "gr-chip-weight gr-hidden";
        vis.append(toSpan, wtSpan);

        const sr = document.createElement("span");
        sr.className = "visually-hidden";

        chip.append(vis, sr);
        row.ul.append(chip);
        row.chipPool.push({ chip, toSpan, wtSpan, sr });
    }
}

function renderAdjacencyList(step, adjList) {
    const snap = step.snapshot;
    if (adjList.length === 0) {
        els.adjList.classList.add("gr-hidden");
        els.adjListEmpty.classList.remove("gr-hidden");
        for (const row of adjRowPool) {
            row.li.className = "gr-adj-row gr-hidden";
        }
        return;
    }

    els.adjList.classList.remove("gr-hidden");
    els.adjListEmpty.classList.add("gr-hidden");
    ensureAdjRowPool(adjList.length);

    const activeSet = new Set(Array.isArray(step.vertexIds) ? step.vertexIds : []);
    const stepEdge = step.edge;
    const trav = traversalState(step);

    for (let i = 0; i < adjList.length; i++) {
        const { id, neighbors } = adjList[i];
        const row = adjRowPool[i];

        const isAddedVertex = step.type === "add-vertex" && activeSet.has(id);
        const isAddedEdgeEndpoint =
            step.type === "add-edge" && stepEdge !== null && (id === stepEdge.from || id === stepEdge.to);
        const isRemovedEdgeEndpoint =
            step.type === "remove-edge" &&
            stepEdge !== null &&
            (id === stepEdge.from || id === stepEdge.to);

        const rowClasses = ["gr-adj-row"];
        const badgeClasses = ["gr-adj-vertex", "mono"];
        let vertexSrSuffix = "";

        if (isAddedVertex) {
            rowClasses.push("gr-adj-row-add");
            badgeClasses.push("gr-state-add");
            vertexSrSuffix = " (added)";
        } else if (isAddedEdgeEndpoint) {
            rowClasses.push("gr-adj-row-endpoint");
            badgeClasses.push("gr-state-endpoint");
            vertexSrSuffix = " (edge endpoint)";
        } else if (isRemovedEdgeEndpoint) {
            rowClasses.push("gr-adj-row-remove");
            badgeClasses.push("gr-state-remove");
            vertexSrSuffix = " (edge removed)";
        }
        if (trav) {
            const vs = travVertexState(trav, id);
            badgeClasses.push(...vs.classes);
            if (id === trav.current) rowClasses.push("gr-trav-row-current");
            vertexSrSuffix = vs.note;
        }

        row.li.className = rowClasses.join(" ");
        row.badge.className = badgeClasses.join(" ");
        row.badgeVis.textContent = `[${id}]`;
        row.badgeSr.textContent = `Vertex ${id}${vertexSrSuffix}: `;

        if (neighbors.length === 0) {
            row.emptyLi.className = "gr-adj-empty-item";
            row.emptyVis.textContent = snap.directed ? "∅ (no outgoing edges)" : "∅ (no edges)";
            row.emptySr.textContent = snap.directed ? "no outgoing edges" : "no edges";
            for (const c of row.chipPool) {
                c.chip.className = "gr-adj-chip mono gr-hidden";
                c.toSpan.textContent = "";
                c.wtSpan.textContent = "";
                c.sr.textContent = "";
            }
        } else {
            row.emptyLi.className = "gr-adj-empty-item gr-hidden";
            ensureAdjChipPool(row, neighbors.length);

            for (let j = 0; j < neighbors.length; j++) {
                const { to, weight } = neighbors[j];
                const slot = row.chipPool[j];
                const isAddedChip =
                    step.type === "add-edge" &&
                    stepEdge !== null &&
                    ((id === stepEdge.from && to === stepEdge.to) ||
                        (!snap.directed && id === stepEdge.to && to === stepEdge.from));

                let chipClass = isAddedChip ? "gr-adj-chip mono gr-chip-add" : "gr-adj-chip mono";
                let travNote = "";
                if (trav) {
                    const es = travEdgeState(trav, id, to, snap.directed);
                    chipClass = "gr-adj-chip mono";
                    if (es.isTree) chipClass += " gr-trav-chip-tree";
                    if (es.isRemoved && !es.isCheck) chipClass += " gr-sp-chip-removed";
                    if (es.isCycle) chipClass += " gr-sp-chip-cycle";
                    if (es.isReject) chipClass += " gr-mst-chip-reject";
                    else if (es.isSkip) chipClass += " gr-sp-chip-removed";
                    else if (es.isCheck) chipClass += " gr-trav-chip-check";
                    travNote = travEdgeNote(trav, es);
                }
                slot.chip.className = chipClass;
                slot.toSpan.textContent = String(to);
                if (snap.weighted) {
                    slot.wtSpan.className = "gr-chip-weight";
                    slot.wtSpan.textContent = ` (${weight})`;
                } else {
                    slot.wtSpan.className = "gr-chip-weight gr-hidden";
                    slot.wtSpan.textContent = "";
                }

                const weightNote = snap.weighted ? `, weight ${weight}` : "";
                const stateNote = isAddedChip ? ", added" : "";
                slot.sr.textContent = `neighbor ${to}${weightNote}${stateNote}${travNote}`;
            }
            for (let j = neighbors.length; j < row.chipPool.length; j++) {
                row.chipPool[j].chip.className = "gr-adj-chip mono gr-hidden";
                row.chipPool[j].toSpan.textContent = "";
                row.chipPool[j].wtSpan.textContent = "";
                row.chipPool[j].sr.textContent = "";
            }
        }
    }

    for (let i = adjList.length; i < adjRowPool.length; i++) {
        adjRowPool[i].li.className = "gr-adj-row gr-hidden";
        adjRowPool[i].badgeVis.textContent = "";
        adjRowPool[i].badgeSr.textContent = "";
    }
}

/* ---------- View 3: Adjacency Matrix (Reused Grid) ---------- */

function headerHighlightClass(id, step, activeSet, trav = null) {
    if (trav) return travVertexState(trav, id).classes.map((c) => `${c}-hdr`).join(" ");
    if (step.type === "add-vertex" && activeSet.has(id)) return "gr-matrix-hdr-add";
    if (step.type === "add-edge" && step.edge && (id === step.edge.from || id === step.edge.to)) {
        return "gr-matrix-hdr-endpoint";
    }
    if (step.type === "remove-edge" && step.edge && (id === step.edge.from || id === step.edge.to)) {
        return "gr-matrix-hdr-remove";
    }
    return "";
}

function rebuildMatrixStructure(ids) {
    const n = ids.length;
    const headRow = document.createElement("tr");
    const corner = document.createElement("th");
    corner.scope = "col";
    corner.className = "gr-matrix-corner";
    const cornerVis = document.createElement("span");
    cornerVis.setAttribute("aria-hidden", "true");
    cornerVis.textContent = "u \\ v";
    const cornerSr = document.createElement("span");
    cornerSr.className = "visually-hidden";
    cornerSr.textContent = "From row vertex to column vertex";
    corner.append(cornerVis, cornerSr);
    headRow.append(corner);

    matrixColHeaders = [];
    for (let j = 0; j < n; j++) {
        const th = document.createElement("th");
        th.scope = "col";
        th.textContent = String(ids[j]);
        headRow.append(th);
        matrixColHeaders.push(th);
    }
    els.adjMatrixHead.replaceChildren(headRow);

    matrixBodyGrid = [];
    const bodyRows = [];
    for (let i = 0; i < n; i++) {
        const tr = document.createElement("tr");
        const rowHdr = document.createElement("th");
        rowHdr.scope = "row";
        rowHdr.textContent = String(ids[i]);
        tr.append(rowHdr);

        const cells = [];
        for (let j = 0; j < n; j++) {
            const td = document.createElement("td");
            const vis = document.createElement("span");
            vis.setAttribute("aria-hidden", "true");
            const sr = document.createElement("span");
            sr.className = "visually-hidden";
            td.append(vis, sr);
            tr.append(td);
            cells.push({ td, vis, sr });
        }
        matrixBodyGrid.push({ rowHdr, cells });
        bodyRows.push(tr);
    }
    els.adjMatrixBody.replaceChildren(...bodyRows);
}

function renderAdjacencyMatrix(step, { ids, matrix }) {
    const snap = step.snapshot;
    const n = ids.length;

    if (n === 0) {
        els.adjMatrix.classList.add("gr-hidden");
        els.adjMatrixEmpty.classList.remove("gr-hidden");
        if (lastMatrixIdsKey !== "") {
            lastMatrixIdsKey = "";
            matrixColHeaders = [];
            matrixBodyGrid = [];
            els.adjMatrixHead.replaceChildren();
            els.adjMatrixBody.replaceChildren();
        }
        return;
    }

    els.adjMatrix.classList.remove("gr-hidden");
    els.adjMatrixEmpty.classList.add("gr-hidden");

    const idsKey = ids.join(",");
    if (idsKey !== lastMatrixIdsKey) {
        rebuildMatrixStructure(ids);
        lastMatrixIdsKey = idsKey;
    }

    els.adjMatrixCaption.textContent =
        `Adjacency matrix for ${n} ${n === 1 ? "vertex" : "vertices"} ` +
        `(${modeLabel(snap.directed, snap.weighted)}); dot indicates null (no edge).`;

    const activeSet = new Set(Array.isArray(step.vertexIds) ? step.vertexIds : []);
    const stepEdge = step.edge;
    const trav = traversalState(step);

    for (let j = 0; j < n; j++) {
        matrixColHeaders[j].className = headerHighlightClass(ids[j], step, activeSet, trav);
    }

    for (let i = 0; i < n; i++) {
        const u = ids[i];
        const row = matrixBodyGrid[i];
        row.rowHdr.className = headerHighlightClass(u, step, activeSet, trav);

        for (let j = 0; j < n; j++) {
            const v = ids[j];
            const val = matrix[i][j];
            const isDiag = i === j;
            const cell = row.cells[j];

            const isAddedCell =
                step.type === "add-edge" &&
                stepEdge !== null &&
                ((u === stepEdge.from && v === stepEdge.to) ||
                    (!snap.directed && u === stepEdge.to && v === stepEdge.from));

            const isRemovedCell =
                step.type === "remove-edge" &&
                stepEdge !== null &&
                ((u === stepEdge.from && v === stepEdge.to) ||
                    (!snap.directed && u === stepEdge.to && v === stepEdge.from));

            let cls = "";
            let travNote = "";
            if (trav && val !== null) {
                const es = travEdgeState(trav, u, v, snap.directed);
                if (es.isReject) cls = "gr-mst-cell-reject";
                else if (es.isSkip) cls = "gr-sp-cell-removed";
                else if (es.isCheck) cls = "gr-trav-cell-check";
                else if (es.isCycle) cls = "gr-sp-cell-cycle";
                else if (es.isTree) cls = "gr-trav-cell-tree";
                else if (es.isRemoved) cls = "gr-sp-cell-removed";
                travNote = travEdgeNote(trav, es);
            }
            if (cls) {
                // traversal class already chosen
            } else if (isAddedCell) cls = "gr-matrix-cell-add";
            else if (isRemovedCell) cls = "gr-matrix-cell-remove";
            else if (val !== null) cls = "gr-matrix-edge";
            else if (isDiag) cls = "gr-matrix-diag";
            if (cell.td.className !== cls) cell.td.className = cls;

            const nextVis = val !== null ? String(val) : "·";
            if (cell.vis.textContent !== nextVis) cell.vis.textContent = nextVis;

            let nextSr;
            if (val !== null) {
                const desc = snap.weighted ? `weight ${val}` : "connected";
                nextSr = `${u} to ${v}: ${desc}${isAddedCell ? ", added" : ""}${travNote}`;
            } else if (isDiag) {
                nextSr = `${u} to ${u}: no self-loop`;
            } else {
                nextSr = `${u} to ${v}: no edge${isRemovedCell ? ", removed" : ""}`;
            }
            if (cell.sr.textContent !== nextSr) cell.sr.textContent = nextSr;
        }
    }
}

/* ---------- Pseudocode, Live State & Player Render ---------- */

function updatePseudocode(step) {
    if (step.traversal) {
        const { info } = ALGOS[step.kind];
        const key = `trav:${step.kind}:${step.mode}`;
        if (key !== currentCodeKey) {
            currentCodeKey = key;
            const lines = step.mode === "all" ? info.pseudocodeAll : info.pseudocode;
            els.codeHeading.textContent = `Pseudocode — ${info.name}${step.mode === "all" ? ", all components" : ""}`;
            els.code.replaceChildren(
                ...lines.map((line) => {
                    const li = document.createElement("li");
                    li.textContent = line;
                    return li;
                }),
            );
        }
    } else {
        updateBuildPseudocode(step);
    }
    const activeLine = step.line ?? 0;
    [...els.code.children].forEach((li, i) => {
        const isCurrent = i + 1 === activeLine;
        li.classList.toggle("active", isCurrent);
        if (isCurrent) li.setAttribute("aria-current", "step");
        else li.removeAttribute("aria-current");
    });
}

function updateBuildPseudocode(step) {
    const op = GRAPH_INFO.pseudocode[step.operation] ? step.operation : "build";
    if (op !== currentCodeKey) {
        currentCodeKey = op;
        els.codeHeading.textContent = `Pseudocode (${OP_LABELS[op] ?? op})`;
        els.code.replaceChildren(
            ...GRAPH_INFO.pseudocode[op].map((line) => {
                const li = document.createElement("li");
                li.textContent = line;
                return li;
            }),
        );
    }
}

/* ---------- Traversal state panel (queue / stack, call stack, visit order) ---------- */

function chipList(listEl, values, emptyText, srLabel, extraClass = () => "", markFirst = true) {
    if (values.length === 0) {
        const li = document.createElement("li");
        li.className = "gr-adj-empty-item";
        li.textContent = emptyText;
        listEl.replaceChildren(li);
        return;
    }
    listEl.replaceChildren(
        ...values.map((text, i) => {
            const li = document.createElement("li");
            const extra = extraClass(i);
            li.className = (markFirst && i === 0 ? "gr-adj-chip mono gr-trav-chip-first" : "gr-adj-chip mono") + (extra ? ` ${extra}` : "");
            const vis = document.createElement("span");
            vis.setAttribute("aria-hidden", "true");
            vis.textContent = text;
            const sr = document.createElement("span");
            sr.className = "visually-hidden";
            sr.textContent = srLabel(text, i);
            li.append(vis, sr);
            return li;
        }),
    );
}

/** Per-vertex table (shortest paths: dist / parent; Kahn: in-degree; DFS: finish order). */
function renderVertexTable(step, trav) {
    const ids = step.snapshot.vertices;
    const target = step.edge ? step.edge.to : null;
    let headers;
    let rowFor;
    if (step.family === "mst" && step.kind === "kruskal") {
        const { label } = dsuComponents(step.dsu.parent, ids);
        els.spTableCaption.textContent = "Union-find table (parent / rank; a root is its own parent)";
        headers = ["Vertex", "parent", "rank", "Set (smallest member)", "Note"];
        rowFor = (v) => {
            const notes = [];
            if (step.dsu.parent[v] === v) notes.push("root");
            const isRootU = step.roots !== null && v === step.roots.u;
            const isRootV = step.roots !== null && v === step.roots.v;
            if (isRootU && isRootV) notes.push(`← find(${step.edge.from}) = find(${step.edge.to})`);
            else if (isRootU) notes.push(`← find(${step.edge.from})`);
            else if (isRootV) notes.push(`← find(${step.edge.to})`);
            return {
                cells: [String(step.dsu.parent[v]), String(step.dsu.rank[v]), String(label[v]), notes.join(" ") || "—"],
                changed: false,
                current: isRootU || isRootV,
            };
        };
    } else if (step.family === "mst") {
        const rows = new Map(primVertexRows(step, ids).map((r) => [r.vertex, r]));
        els.spTableCaption.textContent = "Prim keys (cheapest known edge from the tree to each waiting vertex)";
        headers = ["Vertex", "Status", "key", "via (tree end)"];
        rowFor = (v) => {
            const r = rows.get(v);
            const isEnd = trav.endpoints.has(v) || v === trav.current;
            return {
                cells: [r.status + (isEnd ? " ← current" : ""), r.key, r.via],
                changed: (step.type === "push" || step.type === "update") && v === step.vertex,
                current: isEnd,
            };
        };
    } else if (step.family === "sp") {
        const isDijkstra = step.kind === "dijkstra";
        const settledIndex = new Map(step.settled.map((v, i) => [v, i + 1]));
        els.spTableCaption.textContent = `Distance table from source ${step.source} (∞ = not reached yet)`;
        headers = ["Vertex", "dist", "parent", "Status"];
        rowFor = (v) => {
            const isTarget = v === target;
            const improved = isTarget && step.type === "relax";
            const distText = improved ? `${fmtDist(step.oldDist)} → ${fmtDist(step.newDist)}` : fmtDist(step.dist[v]);
            const status = [];
            if (isDijkstra && settledIndex.has(v)) status.push(`settled #${settledIndex.get(v)}`);
            else if (trav.frontier.has(v)) status.push("in queue");
            else if (step.dist[v] === Infinity) status.push("not reached");
            else status.push(isDijkstra ? "found, not settled" : "reached");
            if (improved) status.push("← just improved");
            else if (isTarget && step.type === "no-improvement") status.push("← checked, no change");
            else if (isTarget && step.type === "negative-cycle") status.push("← still improves: negative cycle");
            if (v === trav.current) status.push("← current");
            return {
                cells: [distText, step.parent[v] === null ? "—" : String(step.parent[v]), status.join(" ")],
                changed: improved,
                current: v === trav.current,
            };
        };
    } else if (step.kind === "topoKahn") {
        els.spTableCaption.textContent = "In-degree table (edges still pointing into each vertex)";
        headers = ["Vertex", "in-degree", "Status"];
        rowFor = (v) => {
            const st = step.status[v];
            const isTarget = v === target;
            const status = [st === "output" ? `output #${trav.orderIndex.get(v)}` : st];
            if (isTarget) status.push(step.type === "ready" ? "← just reached 0" : "← one fewer");
            if (v === trav.current) status.push("← current");
            if (trav.cycleVertices.has(v)) status.push("(on the cycle)");
            return {
                cells: [step.inDegree ? String(step.inDegree[v]) : "—", status.join(" ")],
                changed: isTarget,
                current: v === trav.current,
            };
        };
    } else {
        els.spTableCaption.textContent = "DFS state (finish number = post-order position)";
        headers = ["Vertex", "Status", "Finish #"];
        const postIndex = new Map(step.postOrder.map((v, i) => [v, i + 1]));
        rowFor = (v) => {
            const status = [step.status[v]];
            if (v === trav.current) status.push("← current");
            if (trav.cycleVertices.has(v)) status.push("(on the cycle)");
            return {
                cells: [status.join(" "), postIndex.has(v) ? String(postIndex.get(v)) : "—"],
                changed: step.type === "finish" && v === step.vertex,
                current: v === trav.current,
            };
        };
    }
    els.spTableHead.replaceChildren(
        ...headers.map((h) => {
            const th = document.createElement("th");
            th.scope = "col";
            th.textContent = h;
            return th;
        }),
    );
    els.spTableBody.replaceChildren(
        ...ids.map((v) => {
            const { cells, changed, current } = rowFor(v);
            const tr = document.createElement("tr");
            const cls = [];
            if (current) cls.push("gr-sp-row-current");
            if (changed) cls.push("gr-sp-row-changed");
            tr.className = cls.join(" ");
            const th = document.createElement("th");
            th.scope = "row";
            th.textContent = String(v);
            tr.append(th);
            for (const text of cells) {
                const td = document.createElement("td");
                td.className = "mono";
                td.textContent = text;
                tr.append(td);
            }
            return tr;
        }),
    );
}

/** Parent chain source → v using this frame's parent pointers (null if v is not reached). */
function pathTo(step, v) {
    if (v === null || step.dist[v] === Infinity) return null;
    const path = [v];
    let x = v;
    for (let i = 0; i < step.snapshot.vertices.length && step.parent[x] !== null; i++) {
        x = step.parent[x];
        path.push(x);
    }
    return path.reverse();
}

function showLegend(which) {
    els.travLegend.classList.toggle("gr-hidden", which !== "trav");
    els.spLegend.classList.toggle("gr-hidden", which !== "sp");
    els.topoLegend.classList.toggle("gr-hidden", which !== "topo");
    els.mstLegend.classList.toggle("gr-hidden", which !== "mst");
    els.apspLegend.classList.toggle("gr-hidden", which !== "apsp");
    els.buildLegend.classList.toggle("gr-hidden", which !== "build");
}

function bellmanPassText(step, n) {
    if (step.pass !== null) return `${step.pass} / ${Math.max(0, n - 1)}`;
    return step.type === "start" || step.type === "init" ? "—" : "check";
}

/** Kruskal: sorted edges, components, MST edges. Prim: heap, keys, MST edges. */
function renderMstPanel(step, trav, n) {
    renderVertexTable(step, trav);
    const edgeChips = (edges) => edges.map(mstEdgeText);
    els.travFrontierRow.classList.remove("gr-hidden");
    els.travCallRow.classList.remove("gr-hidden");
    els.travOrderRow.classList.remove("gr-hidden");
    els.travOrderLabel.textContent = `MST edges (total weight ${step.totalWeight})`;
    chipList(els.travOrder, edgeChips(step.treeEdges), "none yet", (t, i) => `MST edge ${i + 1}: ${t}`, () => "gr-trav-chip-tree", false);
    if (step.edge) {
        els.travStatCurrent.textContent = mstEdgeText(step.edge);
    }
    els.travStatComponentLabel.textContent = "Total weight";
    els.travStatComponent.textContent = String(step.totalWeight);

    if (step.kind === "kruskal") {
        const rows = kruskalEdgeRows(step, step.sortedEdges);
        els.travFrontierLabel.textContent = "Sorted edges (▶ = current position)";
        chipList(
            els.travFrontier,
            rows.map((r) => `${r.current ? "▶ " : ""}${mstEdgeText(r.edge)} ${r.status === "waiting" ? "" : r.tag.replace(/^▶ /, "")}`.trim()),
            "no edges",
            (t, i) => `edge ${i + 1}: ${mstEdgeText(rows[i].edge)}, ${rows[i].status}${rows[i].current ? ", current position" : ""}`,
            (i) => {
                const r = rows[i];
                const cls = [];
                if (r.current) cls.push("gr-mst-chip-current");
                if (r.status === "accepted") cls.push("gr-trav-chip-tree");
                if (r.status === "rejected") cls.push("gr-mst-chip-reject");
                if (r.status === "not needed") cls.push("gr-sp-chip-removed");
                return cls.join(" ");
            },
            false,
        );
        const { groups } = dsuComponents(step.dsu.parent, step.snapshot.vertices);
        els.travCallLabel.textContent = `Components (${groups.length})`;
        chipList(els.travCallStack, groups.map((g) => `{${g.join(", ")}}`), "none",
            (t, i) => `component ${i + 1}: vertices ${groups[i].join(", ")}`, () => "", false);
        els.travStatVisitedLabel.textContent = "Components";
        els.travStatVisited.textContent = String(step.components);
        els.travStatEdgesLabel.textContent = "Edges considered";
        els.travStatEdges.textContent = `${step.considered} / ${step.sortedEdges.length}`;
        els.travStatExtraLabel.textContent = "Accepted / rejected";
        els.travStatExtra.textContent = `${step.accepted} / ${step.rejected}`;
        return;
    }

    const heap = primHeapSorted(step.heap);
    els.travFrontierLabel.textContent = "Heap (weight, vertex), min first";
    chipList(
        els.travFrontier,
        heap.map((h) => `(${h.weight}, ${h.vertex}) via ${h.from}${h.stale ? " stale" : ""}`),
        "empty",
        (t, i) => `${i === 0 ? "minimum: " : ""}vertex ${heap[i].vertex} by edge ${heap[i].from}–${heap[i].vertex} weight ${heap[i].weight}` +
            (heap[i].stale ? ", stale entry that will be skipped" : ""),
        (i) => (heap[i].stale ? "gr-sp-chip-stale" : ""),
    );
    const keyIds = Object.keys(step.key).map(Number).sort((a, b) => step.key[a] - step.key[b] || a - b);
    els.travCallLabel.textContent = "Keys of waiting vertices";
    chipList(els.travCallStack, keyIds.map((v) => `${v}: ${step.key[v]}`), "none waiting",
        (t, i) => `vertex ${keyIds[i]} key ${step.key[keyIds[i]]}`, () => "", false);
    els.travStatVisitedLabel.textContent = "In tree";
    els.travStatVisited.textContent = `${step.visited.length} / ${n}`;
    els.travStatEdgesLabel.textContent = "Edges examined";
    els.travStatEdges.textContent = String(step.edgesExamined);
    els.travStatExtraLabel.textContent = "Heap pushes / pops";
    els.travStatExtra.textContent = `${step.pushes} / ${step.pops}`;
}

/* ---------- Floyd-Warshall panel (C33): distance / next-hop matrices, path picker ---------- */

/**
 * Builds one V×V table (thead + tbody) once per vertex set and returns the pooled cells.
 * Every cell: value, role tag and "old → new" spans (aria-hidden; visual only) plus one
 * visually-hidden sentence for screen readers.
 */
function buildApspGrid(headEl, bodyEl, ids, corner) {
    const span = (cls, hidden = true) => {
        const el = document.createElement("span");
        el.className = cls;
        if (hidden) el.setAttribute("aria-hidden", "true");
        return el;
    };
    const headerCell = (tag, scope, id) => {
        const th = document.createElement(tag);
        th.scope = scope;
        const label = span("gr-apsp-hdr-id", false);
        label.textContent = String(id);
        const roleTag = span("gr-apsp-hdr-tag gr-hidden");
        th.append(label, roleTag);
        return { th, roleTag };
    };
    const headRow = document.createElement("tr");
    const cornerTh = document.createElement("th");
    cornerTh.scope = "col";
    cornerTh.className = "gr-matrix-corner";
    cornerTh.textContent = corner;
    const colHdrs = ids.map((id) => headerCell("th", "col", id));
    headRow.append(cornerTh, ...colHdrs.map((h) => h.th));
    headEl.replaceChildren(headRow);

    const rows = ids.map((id) => {
        const tr = document.createElement("tr");
        const rowHdr = headerCell("th", "row", id);
        const cells = ids.map(() => {
            const td = document.createElement("td");
            const val = span("gr-apsp-val");
            const tag = span("gr-apsp-tag gr-hidden");
            const delta = span("gr-apsp-delta gr-hidden");
            const sr = span("visually-hidden", false);
            td.append(val, tag, delta, sr);
            return { td, val, tag, delta, sr };
        });
        tr.append(rowHdr.th, ...cells.map((c) => c.td));
        return { tr, rowHdr, cells };
    });
    bodyEl.replaceChildren(...rows.map((r) => r.tr));
    return { colHdrs, rows };
}

function ensureApspGrids(ids) {
    const key = ids.join(",");
    if (key === apspIdsKey && apspDistGrid) return;
    apspIdsKey = key;
    apspDistGrid = buildApspGrid(els.apspDistHead, els.apspDistBody, ids, "i \\ j");
    apspNextGrid = buildApspGrid(els.apspNextHead, els.apspNextBody, ids, "i \\ j");
}

/** Header tags: "k" on the pivot row / column, "i" on row i, "j" on column j (text cue). */
function setApspHeaders(grid, step) {
    const tagFor = (id, other) => {
        const parts = [];
        if (id === other) parts.push(other === step.i ? "i" : "j");
        if (id === step.k) parts.push("k");
        return parts.join("=");
    };
    step.vertices.forEach((id, x) => {
        const colTag = tagFor(id, step.j);
        const rowTag = tagFor(id, step.i);
        const col = grid.colHdrs[x];
        col.th.className = id === step.k ? "gr-apsp-hdr-pivot" : "";
        col.roleTag.textContent = colTag;
        col.roleTag.className = colTag ? "gr-apsp-hdr-tag" : "gr-apsp-hdr-tag gr-hidden";
        const row = grid.rows[x].rowHdr;
        row.th.className = id === step.k ? "gr-apsp-hdr-pivot" : "";
        row.roleTag.textContent = rowTag;
        row.roleTag.className = rowTag ? "gr-apsp-hdr-tag" : "gr-apsp-hdr-tag gr-hidden";
    });
}

function renderApspMatrices(step) {
    ensureApspGrids(step.vertices);
    setApspHeaders(apspDistGrid, step);
    const n = step.vertices.length;
    for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
            const m = apspCell(step, r, c);
            const cell = apspDistGrid.rows[r].cells[c];
            const cls = [];
            if (m.value === null) cls.push("gr-apsp-inf");
            if (r === c) cls.push("gr-matrix-diag");
            if (m.pivot) cls.push("gr-apsp-pivot");
            for (const role of m.roles) cls.push(`gr-apsp-${role}`);
            if (m.improved) cls.push("gr-apsp-improved");
            cell.td.className = cls.join(" ");
            cell.val.textContent = m.text;
            cell.tag.textContent = m.tag;
            cell.tag.className = m.tag ? "gr-apsp-tag" : "gr-apsp-tag gr-hidden";
            cell.delta.textContent = m.delta;
            cell.delta.className = m.delta ? "gr-apsp-delta" : "gr-apsp-delta gr-hidden";
            cell.sr.textContent = m.sr;
        }
    }
    const showNext = els.apspShowNext.checked;
    els.apspNextWrap.classList.toggle("gr-hidden", !showNext);
    if (!showNext) return;
    setApspHeaders(apspNextGrid, step);
    for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
            const m = apspNextCell(step, r, c);
            const cell = apspNextGrid.rows[r].cells[c];
            const p = step.vertices.indexOf(step.k);
            const cls = [];
            if (r === c) cls.push("gr-matrix-diag");
            if (p !== -1 && (r === p || c === p)) cls.push("gr-apsp-pivot");
            if (m.changed) cls.push("gr-apsp-improved");
            cell.td.className = cls.join(" ");
            cell.val.textContent = m.text;
            cell.tag.textContent = m.changed ? "new" : "";
            cell.tag.className = m.changed ? "gr-apsp-tag" : "gr-apsp-tag gr-hidden";
            cell.delta.className = "gr-apsp-delta gr-hidden";
            cell.sr.textContent = m.changed ? `${m.sr}, just changed` : m.sr;
        }
    }
}

function renderApspPanel(step) {
    renderApspMatrices(step);
    for (const row of [els.travFrontierRow, els.travCallRow, els.travOrderRow]) row.classList.add("gr-hidden");
    const isPair = step.i !== null && step.j !== null;
    els.travStatCurrentLabel.textContent = "Pivot k";
    els.travStatCurrent.textContent = step.k === null ? "—" : String(step.k);
    els.travStatVisitedLabel.textContent = "Comparisons";
    els.travStatVisited.textContent = String(step.comparisons);
    els.travStatEdgesLabel.textContent = "Updates";
    els.travStatEdges.textContent = String(step.updates);
    els.travStatComponentLabel.textContent = "Pair i → j";
    els.travStatComponent.textContent = isPair ? `${step.i} → ${step.j}` : "—";
    if (isPair) {
        els.travStatExtraLabel.textContent = "Via k vs current";
        const verdict = step.type === "improve" ? "updated" : step.improves ? "shorter" : "keep";
        els.travStatExtra.textContent = `${step.viaK} vs ${step.oldDist === null ? "∞" : step.oldDist} (${verdict})`;
    } else {
        els.travStatExtraLabel.textContent = "Negative cycle";
        const checked = step.type === "check" || step.type === "done";
        els.travStatExtra.textContent = !checked
            ? "not checked yet"
            : step.negativeCycleVertices.length ? `yes: ${step.negativeCycleVertices.join(", ")}` : "none";
    }

    // Path picker: only on the final step, when every distance is final.
    const isDone = step.type === "done";
    els.apspFrom.disabled = !isDone;
    els.apspTo.disabled = !isDone;
    els.apspPathBtn.disabled = !isDone;
    els.apspPathHint.textContent = isDone
        ? "Pick two vertices and press Show to draw the shortest path on the graph."
        : "Available on the last step, once every distance is final.";
    if (apspPath && apspPath.step !== step) {
        apspPath = null;
        els.apspPathResult.textContent = "";
    }
}

/** Fill the two path selects with this run's vertices (u = first, v = last by default). */
function fillApspPathSelects(vertices) {
    const fill = (select, selected) => {
        select.replaceChildren(...vertices.map((v) => {
            const opt = document.createElement("option");
            opt.value = String(v);
            opt.textContent = String(v);
            opt.selected = v === selected;
            return opt;
        }));
    };
    fill(els.apspFrom, vertices[0]);
    fill(els.apspTo, vertices[vertices.length - 1]);
    els.apspPathResult.textContent = "";
}

/** Redraw the three graph views for the current step (path overlay changed, step did not). */
function redrawGraphViews(step) {
    const snap = step.snapshot;
    renderSvgGraph(step);
    renderAdjacencyList(step, snapshotToAdjacencyList(snap));
    renderAdjacencyMatrix(step, snapshotToAdjacencyMatrix(snap));
}

function handleApspPath(e) {
    e.preventDefault();
    const step = player.current;
    if (!apspRun || !step || step.family !== "apsp" || step.type !== "done") return;
    const u = Number(els.apspFrom.value);
    const v = Number(els.apspTo.value);
    const summary = apspPathSummary(apspRun.value, u, v);
    apspPath = summary.ok ? { step, path: summary.path, edges: summary.edges } : null;
    els.apspPathResult.textContent = summary.text;
    redrawGraphViews(step);
    window.DSA_UI?.announce?.(summary.text, "polite");
}

function renderTraversalPanel(step) {
    const isTrav = Boolean(step.traversal);
    els.travPanel.classList.toggle("gr-hidden", !isTrav);
    if (!isTrav) {
        showLegend("build");
        return;
    }
    const family = step.family ?? "trav";
    showLegend(family);
    const { info } = ALGOS[step.kind];
    const trav = traversalState(step);
    const n = step.snapshot.vertices.length;
    els.travPanelTitle.textContent = `Algorithm State: ${info.name}`;
    els.spTableWrap.classList.toggle("gr-hidden", family === "trav" || family === "apsp");
    els.apspWrap.classList.toggle("gr-hidden", family !== "apsp");
    els.travStatAlgo.textContent = info.short;
    els.travStatCurrentLabel.textContent = "Current";
    els.travStatCurrent.textContent = trav.current === null ? "—" : String(trav.current);
    els.travStatEdgesLabel.textContent = "Edges checked";
    els.travStatExtraBox.classList.toggle("gr-hidden", family !== "mst" && family !== "apsp");

    if (family === "apsp") {
        renderApspPanel(step);
        return;
    }

    if (family === "mst") {
        renderMstPanel(step, trav, n);
        return;
    }

    if (family === "trav") {
        els.travFrontierRow.classList.remove("gr-hidden");
        els.travOrderRow.classList.remove("gr-hidden");
        els.travOrderLabel.textContent = "Visit order";
        const frontier = step.frontier.map(String);
        if (step.kind === "bfs") {
            els.travFrontierLabel.textContent = "Queue (front → back)";
            chipList(els.travFrontier, frontier, "empty", (v, i) => `${i === 0 ? "front: " : ""}vertex ${v}`);
        } else if (step.kind === "dfsIterative") {
            els.travFrontierLabel.textContent = "Stack (top → bottom)";
            chipList(els.travFrontier, frontier, "empty", (v, i) => `${i === 0 ? "top: " : ""}vertex ${v}`);
        } else {
            els.travFrontierLabel.textContent = "Active vertices (deepest first)";
            chipList(els.travFrontier, frontier, "empty", (v, i) => `${i === 0 ? "deepest: " : ""}vertex ${v}`);
        }
        els.travCallRow.classList.toggle("gr-hidden", step.kind !== "dfsRecursive");
        if (step.kind === "dfsRecursive") {
            els.travCallLabel.textContent = "Call stack (top → bottom)";
            chipList(els.travCallStack, step.callStack.map((v) => `Visit(${v})`), "empty",
                (f, i) => `${i === 0 ? "top frame: " : ""}${f}`);
        }
        chipList(els.travOrder, step.order.map(String), "nothing visited yet", (v, i) => `${i + 1}: vertex ${v}`);
        els.travStatVisitedLabel.textContent = "Visited";
        els.travStatVisited.textContent = `${step.visited.length} / ${n}`;
        els.travStatEdges.textContent = String(step.edgesExamined);
        els.travStatComponentLabel.textContent = "Component";
        els.travStatComponent.textContent = step.component === null ? "—" : String(step.component);
        return;
    }

    renderVertexTable(step, trav);
    els.travStatEdges.textContent = String(step.edgesChecked);

    if (family === "sp") {
        const isDijkstra = step.kind === "dijkstra";
        els.travFrontierRow.classList.toggle("gr-hidden", !isDijkstra);
        if (isDijkstra) {
            els.travFrontierLabel.textContent = "Priority queue (min first)";
            chipList(
                els.travFrontier,
                step.pq.map((e) => `(${e.dist}, ${e.vertex})${e.stale ? " stale" : ""}`),
                "empty",
                (t, i) => {
                    const e = step.pq[i];
                    return `${i === 0 ? "minimum: " : ""}vertex ${e.vertex} at distance ${e.dist}` +
                        (e.stale ? ", stale entry that will be skipped" : "");
                },
                (i) => (step.pq[i].stale ? "gr-sp-chip-stale" : ""),
            );
        }
        const target = step.edge ? step.edge.to : step.vertex;
        els.travCallRow.classList.toggle("gr-hidden", target === null);
        if (target !== null) {
            const path = pathTo(step, target);
            els.travCallLabel.textContent = `Current path ${step.source} → ${target}`;
            chipList(els.travCallStack, path ? path.map(String) : [], `${target} not reached yet (∞)`,
                (v, i) => `${i === 0 ? "source " : "then "}vertex ${v}`);
        }
        els.travOrderRow.classList.toggle("gr-hidden", !isDijkstra);
        if (isDijkstra) {
            els.travOrderLabel.textContent = "Settled order";
            chipList(els.travOrder, step.settled.map(String), "nothing settled yet", (v, i) => `${i + 1}: vertex ${v}`);
        }
        const reached = step.snapshot.vertices.filter((v) => step.dist[v] !== Infinity).length;
        els.travStatVisitedLabel.textContent = isDijkstra ? "Settled" : "Reached";
        els.travStatVisited.textContent = `${isDijkstra ? step.settled.length : reached} / ${n}`;
        els.travStatComponentLabel.textContent = isDijkstra ? "Relaxations" : "Pass (relaxations)";
        els.travStatComponent.textContent = isDijkstra
            ? String(step.relaxations)
            : `${bellmanPassText(step, n)} (${step.relaxations})`;
        return;
    }

    // Topological sort.
    const isKahn = step.kind === "topoKahn";
    els.travFrontierRow.classList.remove("gr-hidden");
    els.travOrderRow.classList.remove("gr-hidden");
    if (isKahn) {
        els.travFrontierLabel.textContent = "Ready set (smallest first)";
        chipList(els.travFrontier, step.ready.map(String), "empty", (v, i) => `${i === 0 ? "next: " : ""}vertex ${v}`);
        els.travCallRow.classList.add("gr-hidden");
    } else {
        els.travFrontierLabel.textContent = "Call stack (top → bottom)";
        chipList(els.travFrontier, step.callStack.map((v) => `Visit(${v})`), "empty",
            (f, i) => `${i === 0 ? "top frame: " : ""}${f}`);
        els.travCallRow.classList.remove("gr-hidden");
        els.travCallLabel.textContent = "Post-order (finish order)";
        chipList(els.travCallStack, step.postOrder.map(String), "nothing finished yet", (v, i) => `finished ${i + 1}: vertex ${v}`);
    }
    els.travOrderLabel.textContent = isKahn ? "Topological order so far" : "Reversed post-order so far";
    chipList(els.travOrder, step.order.map(String), "empty", (v, i) => `${i + 1}: vertex ${v}`);
    els.travStatVisitedLabel.textContent = isKahn ? "Output" : "Finished";
    els.travStatVisited.textContent = `${isKahn ? step.order.length : step.postOrder.length} / ${n}`;
    els.travStatComponentLabel.textContent = "Cycle";
    els.travStatComponent.textContent = step.cycle ? [...step.cycle, step.cycle[0]].join(" → ") : "none found";
}

function render(step, index, p) {
    const prevFocused = document.activeElement;
    const wasAutoPlaying = autoPlaying;
    const wasUserPlay = userInitiatedPlay;
    if (p.atEnd && !p.isPlaying) {
        autoPlaying = false;
        userInitiatedPlay = false;
    }
    const isActivelyPlaying = p.isPlaying || (autoPlaying && !p.atEnd);

    const stepChanged = step !== lastRenderedStep;
    lastRenderedStep = step;

    // Route spoken step narration cleanly via DSA_UI.announce only on manual steps
    // or when user-initiated Play reaches the final frame (avoiding double announcements
    // with operation notify() and avoiding synchronous aria-live off->polite drops).
    const shouldSpeakStep =
        liveReady &&
        !loadingSteps &&
        !isActivelyPlaying &&
        (userStep || (wasUserPlay && wasAutoPlaying && p.atEnd));

    if (stepChanged) {
        const snap = step.snapshot;
        const adjList = snapshotToAdjacencyList(snap);
        const matrixData = snapshotToAdjacencyMatrix(snap);

        updatePseudocode(step);
        renderSvgGraph(step);
        renderAdjacencyList(step, adjList);
        renderAdjacencyMatrix(step, matrixData);
        renderTraversalPanel(step);

        els.stepMessage.setAttribute("aria-live", "off");
        if (els.stepMessage.textContent !== step.message) {
            els.stepMessage.textContent = step.message;
        }
        if (shouldSpeakStep) {
            window.DSA_UI?.announce?.(step.message, "polite");
        }

        els.statVertices.textContent = `${snap.vertices.length} / ${GRAPH_LIMITS.maxVertices}`;
        els.statEdges.textContent = String(snap.edges.length);
        els.statMode.textContent = modeLabel(snap.directed, snap.weighted);
        els.statOperation.textContent = step.traversal
            ? ALGOS[step.kind].info.short
            : OP_LABELS[step.operation] ?? step.operation;

        const err = snapshotIntegrityError(snap, adjList, matrixData);
        els.statIntegrity.textContent = err === null ? "OK" : `Error (${err})`;
    } else {
        els.stepMessage.setAttribute("aria-live", "off");
    }

    els.counter.textContent = `Step ${index + 1} / ${p.length}`;
    els.progress.max = String(Math.max(0, p.length - 1));
    els.progress.value = String(index);
    els.progress.disabled = p.length <= 1;
    els.progress.setAttribute("aria-valuetext", `Step ${index + 1} of ${p.length}: ${step.message}`);

    if (isActivelyPlaying) {
        els.playIcon.textContent = "⏸";
        els.playLabel.textContent = "Pause";
    } else if (p.atEnd) {
        els.playIcon.textContent = "↻";
        els.playLabel.textContent = "Replay";
    } else {
        els.playIcon.textContent = "▶";
        els.playLabel.textContent = "Play";
    }

    els.playBtn.disabled = p.length <= 1;
    els.stepBackBtn.disabled = p.atStart;
    els.resetBtn.disabled = p.atStart;
    els.stepFwdBtn.disabled = p.atEnd;
    const isApsp = step.family === "apsp";
    els.apspNextPivotBtn.classList.toggle("gr-hidden", !isApsp);
    els.apspNextPivotBtn.disabled = !isApsp || nextPivotIndex(p.steps, index) === -1;

    window.DSA_UI?.rescueFocus?.(
        prevFocused,
        els.stepBackBtn,
        els.stepFwdBtn,
        els.playBtn,
        els.resetBtn,
        els.addVertexBtn,
    );
}

/* ---------- Playback Helpers ---------- */

function startPlayback({ byUserAction = false } = {}) {
    if (player.length <= 1) return;
    autoPlaying = true;
    userInitiatedPlay = byUserAction;
    player.play();
}

function pausePlayback() {
    autoPlaying = false;
    userInitiatedPlay = false;
    player.pause();
}

function togglePlayback() {
    if (player.length <= 1) return;
    if (player.isPlaying || autoPlaying) pausePlayback();
    else startPlayback({ byUserAction: true });
}

function loadSteps(steps, { autoPlay = false, landAtEnd = false, apsp = null } = {}) {
    if (!steps || steps.length === 0) return;
    // Any new run (or graph edit) drops the previous Floyd-Warshall result and path overlay.
    apspRun = apsp;
    apspPath = null;
    els.apspPathResult.textContent = "";
    autoPlaying = false;
    userInitiatedPlay = false;
    lastRenderedStep = null;
    const shouldLandAtEnd = landAtEnd || (autoPlay && prefersReducedMotion());
    loadingSteps = true;
    try {
        player.load(steps);
        if (shouldLandAtEnd && steps.length > 1) {
            player.goTo(steps.length - 1);
        }
    } finally {
        loadingSteps = false;
    }
    if (autoPlay && !shouldLandAtEnd && steps.length > 1) {
        startPlayback({ byUserAction: false });
    }
}

/* ---------- Graph Operation Handlers ---------- */

function handleModeToggle() {
    const nextDirected = els.directedToggle.checked;
    const nextWeighted = els.weightedToggle.checked;
    const prevDirected = graph.directed;
    const prevWeighted = graph.weighted;

    const vertices = graph.vertices();
    const currentEdges = graph.edges();
    const nextEdges = [];
    let mergedDuplicates = 0;

    if (prevDirected && !nextDirected) {
        const seenPairs = new Set();
        for (const e of currentEdges) {
            const pairKey = `${Math.min(e.from, e.to)}--${Math.max(e.from, e.to)}`;
            if (seenPairs.has(pairKey)) {
                mergedDuplicates++;
                continue;
            }
            seenPairs.add(pairKey);
            nextEdges.push(
                nextWeighted
                    ? { from: e.from, to: e.to, weight: prevWeighted ? e.weight : 1 }
                    : { from: e.from, to: e.to },
            );
        }
    } else {
        for (const e of currentEdges) {
            nextEdges.push(
                nextWeighted
                    ? { from: e.from, to: e.to, weight: prevWeighted ? e.weight : 1 }
                    : { from: e.from, to: e.to },
            );
        }
    }

    const res = Graph.from({
        directed: nextDirected,
        weighted: nextWeighted,
        vertices,
        edges: nextEdges,
    });

    if (!res.ok) {
        els.directedToggle.checked = prevDirected;
        els.weightedToggle.checked = prevWeighted;
        syncModeInputs();
        notify(res.error, "error");
        return;
    }

    graph = res.value;
    syncModeInputs();
    clearAllFieldValidity();
    loadSteps(res.steps, { autoPlay: false, landAtEnd: true });

    let detail = `Switched to ${modeProse(nextDirected, nextWeighted)} mode.`;
    if (mergedDuplicates > 0) {
        detail =
            `Switched to ${modeProse(nextDirected, nextWeighted)} mode; collapsed ${mergedDuplicates} ` +
            `opposite-direction edge ${mergedDuplicates === 1 ? "pair" : "pairs"} (kept lower-ID → higher-ID edge).`;
    } else if (!prevDirected && nextDirected && nextEdges.length > 0) {
        detail = `Switched to ${modeProse(nextDirected, nextWeighted)} mode (existing edges oriented lower → higher ID).`;
    } else if (!prevWeighted && nextWeighted && nextEdges.length > 0) {
        detail = `Switched to ${modeProse(nextDirected, nextWeighted)} mode (existing edges set to weight 1).`;
    } else if (prevWeighted && !nextWeighted && nextEdges.length > 0) {
        detail = `Switched to ${modeProse(nextDirected, nextWeighted)} mode (custom weights removed).`;
    }

    notify(detail, mergedDuplicates > 0 ? "warning" : "info");
}

function parseVertexIdInput(inputEl, label, fieldKey) {
    const parsed = parseInteger(inputEl.value, {
        min: GRAPH_LIMITS.minId,
        max: GRAPH_LIMITS.maxId,
        label,
    });
    if (!parsed.ok) {
        notify(parsed.error, "error", fieldKey);
        inputEl.focus();
        return null;
    }
    return parsed.value;
}

function handleAddVertex(e) {
    e.preventDefault();
    const id = parseVertexIdInput(els.vertexInput, "Vertex ID", "vertex");
    if (id === null) return;

    const res = graph.addVertex(id);
    if (!res.ok) {
        notify(res.error, "error", "vertex");
        els.vertexInput.focus();
        return;
    }

    loadSteps(res.steps, { autoPlay: false });
    notify(`Added vertex ${id} (${graph.vertexCount}/${GRAPH_LIMITS.maxVertices} vertices).`, "success");
    els.vertexInput.value = "";
    els.vertexInput.focus();
}

function handleRemoveVertex() {
    const id = parseVertexIdInput(els.vertexInput, "Vertex ID", "vertex");
    if (id === null) return;

    const res = graph.removeVertex(id);
    if (!res.ok) {
        notify(res.error, "error", "vertex");
        els.vertexInput.focus();
        return;
    }

    loadSteps(res.steps, { autoPlay: res.steps.length > 1 });
    notify(res.steps[res.steps.length - 1].message, "info");
    els.vertexInput.value = "";
    els.vertexInput.focus();
}

function handleAddEdge(e) {
    e.preventDefault();
    const from = parseVertexIdInput(els.fromInput, "From vertex", "from");
    if (from === null) return;
    const to = parseVertexIdInput(els.toInput, "To vertex", "to");
    if (to === null) return;

    let res;
    if (graph.weighted) {
        const parsedWeight = parseInteger(els.weightInput.value, {
            min: GRAPH_LIMITS.minWeight,
            max: GRAPH_LIMITS.maxWeight,
            label: "Weight",
        });
        if (!parsedWeight.ok) {
            notify(parsedWeight.error, "error", "weight");
            els.weightInput.focus();
            return;
        }
        res = graph.addEdge(from, to, parsedWeight.value);
    } else {
        res = graph.addEdge(from, to);
    }

    if (!res.ok) {
        const invalidField = !graph.hasVertex(from) ? "from" : !graph.hasVertex(to) ? "to" : from === to ? "to" : null;
        notify(res.error, "error", invalidField);
        if (invalidField === "to") els.toInput.focus();
        else els.fromInput.focus();
        return;
    }

    loadSteps(res.steps, { autoPlay: false });
    notify(res.steps[0].message, "success");
    els.fromInput.value = "";
    els.toInput.value = "";
    if (graph.weighted) els.weightInput.value = "";
    els.fromInput.focus();
}

function handleRemoveEdge() {
    const from = parseVertexIdInput(els.fromInput, "From vertex", "from");
    if (from === null) return;
    const to = parseVertexIdInput(els.toInput, "To vertex", "to");
    if (to === null) return;

    const res = graph.removeEdge(from, to);
    if (!res.ok) {
        const invalidField = !graph.hasVertex(from) ? "from" : !graph.hasVertex(to) ? "to" : null;
        notify(res.error, "error", invalidField);
        if (invalidField === "to") els.toInput.focus();
        else els.fromInput.focus();
        return;
    }

    loadSteps(res.steps, { autoPlay: false });
    notify(res.steps[0].message, "info");
    els.fromInput.value = "";
    els.toInput.value = "";
    els.fromInput.focus();
}

function buildSampleGraph({ silent = false, landAtEnd = false, autoPlay = true } = {}) {
    const directed = els.directedToggle.checked;
    const weighted = els.weightedToggle.checked;
    const rawEdges = directed ? [...SAMPLE_EDGES, SAMPLE_DIRECTED_EXTRA] : SAMPLE_EDGES;
    const edges = rawEdges.map((e) =>
        weighted ? { from: e.from, to: e.to, weight: e.weight } : { from: e.from, to: e.to },
    );

    const res = Graph.from({
        directed,
        weighted,
        vertices: SAMPLE_VERTICES,
        edges,
    });
    if (!res.ok) {
        if (!silent) notify(res.error, "error");
        return;
    }

    graph = res.value;
    clearAllFieldValidity();
    loadSteps(res.steps, { autoPlay, landAtEnd });
    if (!silent) {
        notify(
            `Loaded sample ${modeProse(directed, weighted)} graph ` +
            `(${graph.vertexCount} vertices, ${graph.edgeCount} edges).`,
            "success",
        );
    }
}

function handleRandomGraph() {
    const directed = els.directedToggle.checked;
    const weighted = els.weightedToggle.checked;
    const vertexCount = 5 + Math.floor(Math.random() * 4); // 5..8 vertices
    const vertices = Array.from({ length: vertexCount }, (_, i) => i);

    const edgeSet = new Set();
    const edges = [];

    const addUniqueEdge = (u, v) => {
        if (u === v) return false;
        const key = directed ? `${u}->${v}` : `${Math.min(u, v)}--${Math.max(u, v)}`;
        if (edgeSet.has(key)) return false;
        edgeSet.add(key);
        const weight = 1 + Math.floor(Math.random() * 25);
        edges.push(weighted ? { from: u, to: v, weight } : { from: u, to: v });
        return true;
    };

    // Spanning backbone so the random graph starts connected.
    for (let i = 1; i < vertexCount; i++) {
        const parent = Math.floor(Math.random() * i);
        if (directed && Math.random() < 0.35) {
            addUniqueEdge(i, parent);
        } else {
            addUniqueEdge(parent, i);
        }
    }

    const extraTarget = 2 + Math.floor(Math.random() * 4);
    let attempts = 0;
    let addedExtra = 0;
    while (addedExtra < extraTarget && attempts < 40) {
        attempts++;
        const u = Math.floor(Math.random() * vertexCount);
        const v = Math.floor(Math.random() * vertexCount);
        if (addUniqueEdge(u, v)) addedExtra++;
    }

    const res = Graph.from({ directed, weighted, vertices, edges });
    if (!res.ok) {
        notify(res.error, "error");
        return;
    }

    graph = res.value;
    clearAllFieldValidity();
    loadSteps(res.steps, { autoPlay: true });
    notify(
        `Generated random ${modeProse(directed, weighted)} graph ` +
        `(${graph.vertexCount} vertices, ${graph.edgeCount} edges).`,
        "success",
    );
}

function handleClear() {
    const res = graph.clear();
    clearAllFieldValidity();
    loadSteps(res.steps, { autoPlay: false });
    notify(res.steps[0].message, "info");
}

/**
 * Enable only the algorithms that apply to the current graph mode and explain why inline.
 * Topological sort needs a directed graph; minimum spanning trees need an undirected one.
 */
function syncTraversalInputs() {
    const directed = els.directedToggle.checked;
    const weighted = els.weightedToggle.checked;
    const mode = directed ? "directed" : "undirected";
    let switched = false;
    for (const opt of els.travAlgo.options) {
        const a = ALGOS[opt.value];
        if (!a || !a.needs) continue;
        const ok = a.needs === mode;
        opt.disabled = !ok;
        opt.textContent = ok ? a.label : `${a.label}: needs ${a.needs === "directed" ? "a directed" : "an undirected"} graph`;
        if (!ok && opt.selected) switched = true;
    }
    const was = switched ? ALGOS[els.travAlgo.value].label : null;
    if (switched) els.travAlgo.value = "bfs";

    const algo = ALGOS[els.travAlgo.value];
    const family = algo.family;
    els.travAll.disabled = family !== "trav";
    if (family !== "trav") els.travAll.checked = false;
    const startOff = family === "topo" || family === "apsp" || els.travAlgo.value === "kruskal" || (family === "trav" && els.travAll.checked);
    els.travStart.disabled = startOff;
    if (startOff) {
        els.travStart.setAttribute("aria-invalid", "false");
        els.travStart.removeAttribute("aria-describedby");
    }

    const notes = [];
    if (switched) notes.push(`Switched to BFS because ${was} does not apply to a ${mode} graph.`);
    if (!directed) {
        notes.push("Topological sort is off: an undirected edge points both ways, so neither endpoint can come first. Turn on Directed to use it.");
    } else {
        notes.push("Minimum spanning tree is off: Kruskal and Prim need an undirected graph (the directed version is a different problem, the minimum arborescence). Turn off Directed to use them.");
    }
    if (family === "sp") {
        notes.push(weighted ? "Edge weights are the costs (1–99, never negative)." : "Unweighted graph: every edge costs 1.");
        if (els.travAlgo.value === "bellmanFord") {
            notes.push("Negative weights (and negative cycles) cannot be entered here; the detection pass still runs.");
        }
    } else if (family === "apsp") {
        notes.push(weighted ? "Edge weights are the costs (1–99)." : "Unweighted graph: every edge costs 1.");
        notes.push(`Floyd-Warshall finds the shortest path between every pair at once, so the start vertex is not used. ` +
            `It runs about V³ comparisons (a complete 12-vertex graph gives 1,700+ steps); use “Next pivot” to skip ahead.`);
    } else if (family === "topo") {
        notes.push("Topological sort uses every vertex, so the start vertex is not used.");
    } else if (family === "mst") {
        if (!weighted) notes.push("Unweighted graph: every edge counts as weight 1.");
        notes.push(els.travAlgo.value === "kruskal"
            ? "Kruskal works on the whole edge list, so the start vertex is not used; a disconnected graph gives a spanning forest."
            : "Prim grows one tree from the start vertex; on a disconnected graph it covers only that component.");
    }
    if (family !== "trav") notes.push("“All components” only applies to BFS / DFS.");
    els.travAlgoHint.textContent = notes.join(" ");
    els.travSummary.textContent = algo.info.summary;
    els.travBtn.textContent = family === "trav" ? "Traverse" : "Run";
}

function handleTraverse(e) {
    e.preventDefault();
    const kind = els.travAlgo.value;
    const algo = ALGOS[kind];
    if (!algo) return;
    const all = algo.family === "trav" && els.travAll.checked;
    let start = null;
    if (!all && algo.family !== "topo" && algo.family !== "apsp" && kind !== "kruskal") {
        const parsed = algo.family === "mst" ? parseMstStart(els.travStart.value, graph) : parseStartVertex(els.travStart.value, graph);
        if (!parsed.ok) {
            notify(parsed.error, "error");
            els.travStart.setAttribute("aria-invalid", "true");
            els.travStart.setAttribute("aria-describedby", "graphError");
            els.travStart.focus();
            return;
        }
        start = parsed.value;
    }
    els.travStart.setAttribute("aria-invalid", "false");
    els.travStart.removeAttribute("aria-describedby");

    let res;
    if (algo.family === "trav") res = traceTraversal(kind, graph, start, { allComponents: all });
    else if (algo.family === "sp") res = traceShortestPath(kind, graph, start);
    else if (algo.family === "mst") res = traceMst(kind, graph, start);
    else if (algo.family === "apsp") res = floydWarshall(graph);
    else res = topologicalSort(graph, algo.method);

    // A topological sort that finds a cycle is ok:false but still has steps to replay.
    if (!res.ok && res.steps.length === 0) {
        notify(res.error, "error");
        return;
    }
    // One shared snapshot per run: the graph does not change while an algorithm runs.
    const snapshot = graph.snapshot();
    const steps = res.steps.map((s) => ({
        ...s,
        traversal: true,
        family: algo.family,
        kind,
        mode: algo.family === "trav" ? res.value.mode : "single",
        source: start,
        sortedEdges: kind === "kruskal" ? res.value.sortedEdges : null,
        snapshot,
        operation: "traversal",
        vertexIds: s.vertex === null || s.vertex === undefined ? [] : [s.vertex],
    }));
    const apsp = algo.family === "apsp" && res.ok ? { value: res.value } : null;
    if (apsp) fillApspPathSelects(res.value.vertices);
    loadSteps(steps, { autoPlay: false, apsp });

    const { info } = algo;
    const n = snapshot.vertices.length;
    const ready = `${steps.length} steps ready; press Play or Step.`;
    if (!res.ok) {
        notify(`${info.short}: ${res.error} ${ready}`, "warning");
        return;
    }
    const { value } = res;
    let summary;
    if (algo.family === "trav") {
        summary = all
            ? `${info.short} over all components: ${value.componentCount} ${value.componentCount === 1 ? "component" : "components"}, order ${value.order.join(", ")}.`
            : `${info.short} from ${start}: reached ${value.order.length} of ${n} ${n === 1 ? "vertex" : "vertices"}, order ${value.order.join(", ")}.`;
    } else if (algo.family === "sp") {
        const dists = snapshot.vertices.map((v) => `${v}: ${fmtDist(value.dist[v])}`).join(", ");
        summary = `${info.short} from ${start}: distances ${dists}.`;
    } else if (algo.family === "apsp") {
        summary = `${info.short}: all-pairs distances for ${n} ${n === 1 ? "vertex" : "vertices"} after ` +
            `${value.comparisons} comparisons and ${value.updates} updates` +
            (value.negativeCycle ? `; negative cycle through ${value.negativeCycleVertices.join(", ")}.` : ".");
    } else if (algo.family === "mst") {
        summary = `${info.short}: ${value.edgeCount} ${value.edgeCount === 1 ? "edge" : "edges"}, total weight ${value.totalWeight}` +
            (value.isSpanningTree
                ? "."
                : kind === "kruskal"
                    ? ` (spanning forest of ${value.componentCount} components).`
                    : ` (covers only ${value.covered.join(", ")}; not reached: ${value.uncovered.join(", ")}).`);
    } else {
        summary = `${info.short}: order ${value.order.join(", ")}.`;
    }
    notify(`${summary} ${ready}`, "success");
}

/* ---------- Event Wiring ---------- */

els.travForm.addEventListener("submit", handleTraverse);
els.travAll.addEventListener("change", syncTraversalInputs);
els.travAlgo.addEventListener("change", syncTraversalInputs);

els.directedToggle.addEventListener("change", handleModeToggle);
els.weightedToggle.addEventListener("change", handleModeToggle);

els.vertexForm.addEventListener("submit", handleAddVertex);
els.removeVertexBtn.addEventListener("click", handleRemoveVertex);
els.edgeForm.addEventListener("submit", handleAddEdge);
els.removeEdgeBtn.addEventListener("click", handleRemoveEdge);

els.sampleBtn.addEventListener("click", () => buildSampleGraph({ autoPlay: true }));
els.randomBtn.addEventListener("click", handleRandomGraph);
els.clearBtn.addEventListener("click", handleClear);

const playerControls = {
    toggle: byUser(() => {
        if (sidebarOpen() || player.length <= 1) return;
        togglePlayback();
    }),
    pause: byUser(() => {
        if (sidebarOpen()) return;
        pausePlayback();
    }),
    next: byUser(() => {
        if (sidebarOpen() || player.atEnd) return;
        pausePlayback();
        player.next();
    }),
    prev: byUser(() => {
        if (sidebarOpen() || player.atStart) return;
        autoPlaying = false;
        player.prev();
    }),
    reset: byUser(() => {
        if (sidebarOpen() || player.atStart) return;
        autoPlaying = false;
        player.reset();
    }),
    // Floyd-Warshall only: jump to the next "pivot" step (or the final check after the last one).
    nextPivot: byUser(() => {
        if (sidebarOpen()) return;
        const target = nextPivotIndex(player.steps, player.index);
        if (target === -1) return;
        pausePlayback();
        player.goTo(target);
    }),
};

els.playBtn.addEventListener("click", playerControls.toggle);
els.stepFwdBtn.addEventListener("click", playerControls.next);
els.stepBackBtn.addEventListener("click", playerControls.prev);
els.resetBtn.addEventListener("click", playerControls.reset);
els.apspNextPivotBtn.addEventListener("click", playerControls.nextPivot);
els.apspShowNext.addEventListener("change", () => {
    if (player.current && player.current.family === "apsp") renderApspMatrices(player.current);
    else els.apspNextWrap.classList.toggle("gr-hidden", !els.apspShowNext.checked);
});
els.apspPathForm.addEventListener("submit", handleApspPath);
els.speed.addEventListener("change", () => player.setSpeed(Number(els.speed.value)));
els.progress.addEventListener("input", byUser(() => {
    const target = Number(els.progress.value);
    pausePlayback();
    player.goTo(target);
}));

bindPlayerKeys(document, playerControls);

/* ---------- Static Metadata & Complexity Table (from GRAPH_INFO) ---------- */

function parseComplexityPair(entry) {
    const parts = String(entry ?? "").split("|").map((s) => s.trim());
    const listPart = (parts[0] ?? "").replace(/^Adjacency List:\s*/i, "");
    const matrixPart = (parts[1] ?? "").replace(/^Adjacency Matrix:\s*/i, "");
    return [listPart || "—", matrixPart || "—"];
}

$("graphName").textContent = GRAPH_INFO.name;
$("graphSummary").textContent = GRAPH_INFO.summary;
$("cxAddEdge").textContent = GRAPH_INFO.complexity.addEdge;
$("cxHasEdge").textContent = GRAPH_INFO.complexity.hasEdge;
$("cxNeighbors").textContent = GRAPH_INFO.complexity.neighbors;
$("cxSpace").textContent = GRAPH_INFO.complexity.space;

const CX_SPEC = [
    ["Add Vertex", "addVertex", "Matrix reallocates and copies all V² entries into a (V + 1) × (V + 1) grid."],
    ["Remove Vertex", "removeVertex", "List scans all lists in directed mode to remove incoming edges; matrix rebuilds without that row and column."],
    ["Add Edge", "addEdge", "Sorted lists insert in order and reject duplicates (unsorted lists without duplicate checks are O(1))."],
    ["Remove Edge", "removeEdge", "Undirected mode updates both adj[u] and adj[v]; directed mode updates only adj[u]."],
    ["Edge Lookup (hasEdge)", "hasEdge", "List scans adj[u] linearly (binary search on a sorted array would be O(log deg(u))); matrix checks M[u][v] !== null in O(1)."],
    ["List Neighbors", "neighbors", "List visits only existing edges; matrix scans all V columns."],
    ["Space", "space", "Sparse graphs (E ≪ V²) save substantial memory with lists."],
];

const cxBody = $("cxTable");
cxBody.replaceChildren(
    ...CX_SPEC.map(([label, key, note]) => {
        const [listCx, matrixCx] = parseComplexityPair(GRAPH_INFO.complexity[key]);
        const tr = document.createElement("tr");
        const th = document.createElement("th");
        th.scope = "row";
        th.textContent = label;
        const tdList = document.createElement("td");
        tdList.textContent = listCx;
        const tdMatrix = document.createElement("td");
        tdMatrix.textContent = matrixCx;
        const tdNote = document.createElement("td");
        tdNote.textContent = note;
        tr.append(th, tdList, tdMatrix, tdNote);
        return tr;
    }),
);

const travCxBody = $("travCxTable");
travCxBody.replaceChildren(
    ...Object.values(ALGOS).map(({ family, info, cx }) => {
        const tr = document.createElement("tr");
        const th = document.createElement("th");
        th.scope = "row";
        th.textContent = info.name;
        const space = family === "trav" ? `${info.complexity.space} (${info.frontierName} + visited)` : info.complexity.space;
        const cells = (cx ?? [info.complexity.timeList, info.complexity.timeMatrix, space]).map((text) => {
            const td = document.createElement("td");
            td.textContent = text;
            return td;
        });
        tr.append(th, ...cells);
        return tr;
    }),
);

/* ---------- Silent Initial Load ---------- */

syncModeInputs();
syncTraversalInputs();
buildSampleGraph({ silent: true, landAtEnd: true, autoPlay: false });
announceReady = true;
liveReady = true;
