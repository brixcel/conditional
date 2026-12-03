/**
 * Algorithm Techniques page controller (C25): recursion, dynamic programming,
 * greedy and backtracking demos on one page with one shared StepPlayer.
 *
 * Logic and steps come from src/algorithms/{recursion,dynamic-programming,greedy,backtracking}.js.
 * Text inputs are parsed by ./techniques-input.js; layout and derived marks come from
 * src/core/technique-views.js and src/core/tree-layout.js. Every frame on screen is a
 * recorded step: panels only decide where to draw it.
 * No inline style writes and no raw HTML writes: classes, attributes and textContent only.
 */
import { StepPlayer } from "../core/step-player.js";
import { bindPlayerKeys } from "../core/player-keys.js";
import { layoutGeneralTree } from "../core/tree-layout.js";
import {
    toGeneralTree,
    callCountsByArg,
    repeatOrdinals,
    tracebackCells,
    attackLine,
    hanoiDiscLayout,
    HANOI_GEOMETRY,
    timeToX,
} from "../core/technique-views.js";
import { RECURSION_INFO, HANOI_PEGS } from "../algorithms/recursion.js";
import { DP_INFO } from "../algorithms/dynamic-programming.js";
import { GREEDY_INFO } from "../algorithms/greedy.js";
import { BACKTRACKING_INFO } from "../algorithms/backtracking.js";
import { parseWhole, parseIntList, parseIntervals, parseLetters } from "./techniques-input.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const $ = (id) => document.getElementById(id);

const els = {
    techName: $("techName"),
    techSummary: $("techSummary"),
    techProps: $("techProps"),
    runForm: $("runForm"),
    demoSelect: $("demoSelect"),
    inputHint: $("inputHint"),
    defaultsBtn: $("defaultsBtn"),
    errorBanner: $("techError"),
    statusBanner: $("techStatus"),
    playerTitle: $("playerTitle"),
    counter: $("stepCounter"),
    resetBtn: $("resetBtn"),
    stepBackBtn: $("stepBackBtn"),
    playBtn: $("playBtn"),
    playIcon: $("playIcon"),
    playLabel: $("playLabel"),
    stepFwdBtn: $("stepFwdBtn"),
    runBtn: $("runBtn"),
    speed: $("speedSelect"),
    progress: $("progress"),
    stepMessage: $("stepMessage"),
    codeHeading: $("codeHeading"),
    code: $("pseudocode"),
    statGrid: $("statGrid"),
    cxTable: $("cxTable"),
};

const reducedMotionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
const prefersReducedMotion = () => Boolean(reducedMotionQuery && reducedMotionQuery.matches);

function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
}

function htmlEl(tag, className = "", text = "") {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
}

const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/* ---------------- demo registry ---------------- */

const wholeField = (id, label, { min, max }) => ({
    id,
    limit: `(${min}–${max})`,
    parse: (text) => parseWhole(text, { label, min, max }),
});

const KS = DP_INFO.knapsack01.limits;
const LCS_L = DP_INFO.lcs.limits;
const COIN_L = GREEDY_INFO.coinChange.limits;
const ACT_L = GREEDY_INFO.activitySelection.limits;
const SUB_L = BACKTRACKING_INFO.subsetSum.limits;

const DEMOS = {
    factorial: {
        technique: "Recursion",
        info: RECURSION_INFO.factorial,
        panels: ["panelStack", "panelTree"],
        fields: [wholeField("factN", "n", RECURSION_INFO.factorial.limits)],
        hint: "Watch the stack grow to depth n before the first return, then shrink as answers multiply back up.",
    },
    fibonacciNaive: {
        technique: "Recursion",
        info: RECURSION_INFO.fibonacciNaive,
        panels: ["panelStack", "panelTree", "panelCounts"],
        fields: [wholeField("fibNaiveN", "n", RECURSION_INFO.fibonacciNaive.limits)],
        hint: "Each call makes two more calls. ↻ marks a value being computed again; the table counts every repeat.",
    },
    towerOfHanoi: {
        technique: "Recursion",
        info: RECURSION_INFO.towerOfHanoi,
        panels: ["panelHanoi", "panelStack"],
        fields: [wholeField("hanoiN", "Number of discs", RECURSION_INFO.towerOfHanoi.limits)],
        hint: "The tower moves from peg A to peg C. A larger disc never sits on a smaller one.",
    },
    fibonacciMemo: {
        technique: "Dynamic Programming",
        info: DP_INFO.fibonacciMemo,
        panels: ["panelStrip", "panelStack"],
        fields: [wholeField("memoN", "n", DP_INFO.fibonacciMemo.limits)],
        hint: "Same recursion as the naive version, but answers are written into the memo. A repeated call becomes a cache hit.",
    },
    fibonacciTable: {
        technique: "Dynamic Programming",
        info: DP_INFO.fibonacciTable,
        panels: ["panelStrip"],
        fields: [wholeField("tableN", "n", DP_INFO.fibonacciTable.limits)],
        hint: "Bottom-up: fill dp[0], dp[1], then each cell from the two before it. No recursion at all.",
    },
    knapsack01: {
        technique: "Dynamic Programming",
        info: DP_INFO.knapsack01,
        panels: ["panelGrid"],
        fields: [
            {
                id: "ksWeights",
                limit: `(1–${KS.maxItems} items, each 1–${KS.maxWeight})`,
                parse: (t) => parseIntList(t, { label: "Weights", min: 1, max: KS.maxWeight, maxCount: KS.maxItems }),
            },
            {
                id: "ksValues",
                limit: `(each 1–${KS.maxValue})`,
                parse: (t) => parseIntList(t, { label: "Values", min: 1, max: KS.maxValue, maxCount: KS.maxItems }),
            },
            wholeField("ksCap", "Capacity", { min: 1, max: KS.maxCapacity }),
        ],
        hint: "Row i uses items 1..i, column w is the capacity. Each item is either taken once or skipped.",
    },
    lcs: {
        technique: "Dynamic Programming",
        info: DP_INFO.lcs,
        panels: ["panelGrid"],
        fields: [
            {
                id: "lcsA",
                limit: `(0–${LCS_L.maxLength} letters a–z)`,
                parse: (t) => parseLetters(t, { label: "First string", maxLength: LCS_L.maxLength }),
            },
            {
                id: "lcsB",
                limit: `(0–${LCS_L.maxLength} letters a–z)`,
                parse: (t) => parseLetters(t, { label: "Second string", maxLength: LCS_L.maxLength }),
            },
        ],
        hint: "Letters are compared in order but do not have to be next to each other. Input is lowercased.",
    },
    coinChange: {
        technique: "Greedy",
        info: GREEDY_INFO.coinChange,
        panels: ["panelCoins"],
        fields: [
            {
                id: "coinValues",
                limit: `(1–${COIN_L.maxKinds} different values, each 1–${COIN_L.maxCoin})`,
                parse: (t) => parseIntList(t, { label: "Coin values", min: 1, max: COIN_L.maxCoin, maxCount: COIN_L.maxKinds, unique: true }),
            },
            wholeField("coinAmount", "Amount", { min: 0, max: COIN_L.maxAmount }),
        ],
        hint: "Try 1, 3, 4 with amount 6 to see greedy fail, or 1, 5, 10, 25 with amount 63 to see it succeed.",
    },
    activitySelection: {
        technique: "Greedy",
        info: GREEDY_INFO.activitySelection,
        panels: ["panelActivities"],
        fields: [
            {
                id: "actList",
                limit: `(1–${ACT_L.maxCount} pairs, times ${ACT_L.minTime}–${ACT_L.maxTime})`,
                parse: (t) => parseIntervals(t, ACT_L),
            },
        ],
        hint: "Write each activity as start-end, e.g. 1-4. Intervals are half-open: 1-4 and 4-6 do not overlap.",
    },
    nQueens: {
        technique: "Backtracking",
        info: BACKTRACKING_INFO.nQueens,
        panels: ["panelQueens"],
        fields: [wholeField("queensN", "Board size n", BACKTRACKING_INFO.nQueens.limits)],
        hint: "One queen per row, tried left to right. The search stops at the first solution.",
    },
    subsetSum: {
        technique: "Backtracking",
        info: BACKTRACKING_INFO.subsetSum,
        panels: ["panelSubset"],
        fields: [
            {
                id: "ssNums",
                limit: `(1–${SUB_L.maxItems} numbers, each 1–${SUB_L.maxItem})`,
                parse: (t) => parseIntList(t, { label: "Numbers", min: 1, max: SUB_L.maxItem, maxCount: SUB_L.maxItems }),
            },
            wholeField("ssTarget", "Target", { min: SUB_L.minTarget, max: SUB_L.maxTarget }),
        ],
        hint: "Numbers are tried largest first. Left branch = include, right branch = exclude. Stops at the first subset found.",
    },
};

const PANEL_IDS = [
    "panelStack", "panelTree", "panelCounts", "panelHanoi", "panelStrip",
    "panelGrid", "panelCoins", "panelActivities", "panelQueens", "panelSubset",
];

/* ---------------- state ---------------- */

let ctx = null; // { key, demo, values, result, steps }
let lastRenderedStep = null;
let lastIndex = -1;
let notifyTimerId = 0;
let announceReady = false;
let suppressStepLive = false;

const player = new StepPlayer({ onStep: render, baseDelay: 750 });
player.setSpeed(Number(els.speed.value) || 1);

/* ---------------- feedback ---------------- */

const LIVE_BASE_CLASS = "alert-banner alert-live bst-live";

function clearBanner(el) {
    el.textContent = "";
    el.className = LIVE_BASE_CLASS;
}

function markInvalid(fieldId) {
    for (const demo of Object.values(DEMOS)) {
        for (const f of demo.fields) {
            const input = $(f.id);
            const bad = f.id === fieldId;
            input.setAttribute("aria-invalid", bad ? "true" : "false");
            if (bad) input.setAttribute("aria-describedby", "techError");
            else input.removeAttribute("aria-describedby");
        }
    }
}

/** Errors go to the static role="alert" banner; status text is visual and announced via DSA_UI. */
function notify(msg, type = "info", invalidField = null) {
    if (notifyTimerId) {
        clearTimeout(notifyTimerId);
        notifyTimerId = 0;
    }
    markInvalid(invalidField);
    if (!msg) {
        clearBanner(els.errorBanner);
        clearBanner(els.statusBanner);
        return;
    }
    if (type === "error") {
        clearBanner(els.statusBanner);
        els.errorBanner.className = `${LIVE_BASE_CLASS} alert-error`;
        if (els.errorBanner.textContent === msg) {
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
    if (announceReady) window.DSA_UI?.announce?.(msg, "polite");
}

/* ---------------- shared tree view (call tree, subset tree) ---------------- */

function createTreeView({ stage, svg, desc, levelGap, minGap, radius }) {
    const edgeLayer = svgEl("g", { class: "tq-edges" });
    const nodeLayer = svgEl("g", { class: "tq-nodes" });
    svg.append(edgeLayer, nodeLayer);
    let nodes = new Map();
    let edges = new Map();

    function mount(flat, { label, edgeLabel = null }) {
        edgeLayer.replaceChildren();
        nodeLayer.replaceChildren();
        nodes = new Map();
        edges = new Map();
        const layout = layoutGeneralTree(toGeneralTree(flat), { levelGap, minGap });
        const padX = radius + 14;
        const padTop = radius + 16;
        const padBottom = radius + 26;
        const width = Math.max(layout.width, minGap) + padX * 2;
        const height = layout.height + padTop + padBottom;
        svg.setAttribute("width", String(Math.round(width)));
        svg.setAttribute("height", String(Math.round(height)));
        svg.setAttribute("viewBox", `0 0 ${Math.round(width)} ${Math.round(height)}`);

        const byId = new Map(flat.map((n) => [n.id, n]));
        const pos = new Map();
        for (const p of layout.nodes) pos.set(p.id, { x: p.x + padX, y: p.y + padTop });

        for (const e of layout.edges) {
            const a = pos.get(e.from);
            const b = pos.get(e.to);
            const g = svgEl("g", { class: "tq-edge tq-hidden" });
            const line = svgEl("line", { class: "hp-edge", x1: a.x, y1: a.y, x2: b.x, y2: b.y });
            g.append(line);
            const text = edgeLabel ? edgeLabel(byId.get(e.to)) : "";
            if (text) {
                const t = svgEl("text", {
                    class: "hp-node-index tq-edge-label",
                    x: (a.x + b.x) / 2 + (b.x < a.x ? -8 : 8),
                    y: (a.y + b.y) / 2,
                    "text-anchor": b.x < a.x ? "end" : "start",
                });
                t.textContent = text;
                g.append(t);
            }
            edgeLayer.append(g);
            edges.set(e.to, g);
        }

        for (const p of layout.nodes) {
            const { x, y } = pos.get(p.id);
            const g = svgEl("g", { class: "hp-node tq-hidden", transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` });
            const title = svgEl("title");
            const circle = svgEl("circle", { class: "hp-node-circle", r: radius });
            const value = svgEl("text", { class: "hp-node-value" });
            value.textContent = label(byId.get(p.id));
            const sub = svgEl("text", { class: "hp-node-index tq-node-sub", y: radius + 14 });
            const badge = svgEl("text", { class: "hp-node-index tq-badge", x: radius + 2, y: -radius + 2, "text-anchor": "start" });
            g.append(title, circle, value, sub, badge);
            nodeLayer.append(g);
            nodes.set(p.id, { g, title, sub, badge, x, y });
        }
    }

    /** decorate(node) -> { cls, sub, badge, title, edgeCls } for every node present in this step. */
    function update(present, decorate) {
        for (const [id, entry] of nodes) {
            const node = present.get(id);
            const edge = edges.get(id);
            if (!node) {
                entry.g.setAttribute("class", "hp-node tq-hidden");
                if (edge) edge.setAttribute("class", "tq-edge tq-hidden");
                continue;
            }
            const d = decorate(node);
            entry.g.setAttribute("class", `hp-node ${d.cls || ""}`.trim());
            entry.sub.textContent = d.sub || "";
            entry.badge.textContent = d.badge || "";
            entry.title.textContent = d.title || "";
            if (edge) edge.setAttribute("class", `tq-edge ${d.edgeCls || ""}`.trim());
        }
    }

    function setDesc(text) {
        desc.textContent = text;
    }

    /** Scroll the stage horizontally so node `id` is visible (scrollLeft is a property, not a style). */
    function reveal(id) {
        const e = nodes.get(id);
        if (!e || stage.scrollWidth <= stage.clientWidth) return;
        const left = stage.scrollLeft;
        const w = stage.clientWidth;
        if (e.x < left + 40 || e.x > left + w - 40) stage.scrollLeft = Math.max(0, e.x - w / 2);
    }

    return { mount, update, setDesc, reveal };
}

/* ---------------- panel: call stack ---------------- */

const stackList = $("stackList");
const stackPool = [];
const stackEmpty = htmlEl("li", "text-muted text-italic tq-frame-empty tq-hidden", "Stack is empty: every call has returned.");
stackList.append(stackEmpty);

function renderStack(step) {
    const frames = step.callStack || [];
    while (stackPool.length < frames.length) {
        const li = htmlEl("li", "tq-frame");
        const tag = htmlEl("span", "tq-frame-tag");
        const label = htmlEl("span", "tq-frame-label mono");
        const depth = htmlEl("span", "tq-frame-depth");
        li.append(tag, label, depth);
        stackList.append(li);
        stackPool.push({ li, tag, label, depth });
    }
    stackPool.forEach((slot, i) => {
        const f = frames[i];
        if (!f) {
            slot.li.className = "tq-frame tq-hidden";
            return;
        }
        const top = i === 0;
        slot.li.className = top ? "tq-frame tq-frame-top" : "tq-frame";
        slot.tag.textContent = top ? "▶ running" : "waiting";
        slot.label.textContent = f.label;
        slot.depth.textContent = `depth ${frames.length - i}`;
    });
    stackEmpty.className = frames.length === 0
        ? "text-muted text-italic tq-frame-empty"
        : "text-muted text-italic tq-frame-empty tq-hidden";
}

/* ---------------- panel: call tree ---------------- */

const callTree = createTreeView({
    stage: $("treeStage"),
    svg: $("treeSvg"),
    desc: $("treeSvgDesc"),
    levelGap: 66,
    minGap: 46,
    radius: 18,
});
let callOrdinals = new Map();
let callTotal = 0;

function mountCallTree() {
    const final = ctx.steps.at(-1).tree || [];
    callTotal = final.length;
    callOrdinals = ctx.key === "fibonacciNaive" ? repeatOrdinals(final) : new Map();
    $("repeatLegend").hidden = ctx.key !== "fibonacciNaive";
    callTree.mount(final, { label: (n) => String(n.arg) });
}

function renderCallTree(step) {
    const tree = step.tree || [];
    const present = new Map(tree.map((n) => [n.id, n]));
    const waiting = new Set((step.callStack || []).map((f) => f.id));
    const justReturned = step.returned ? step.returned.id : null;
    callTree.update(present, (n) => {
        const k = callOrdinals.get(n.id) || 1;
        const repeat = k > 1;
        const badge = repeat ? `↻${k}` : "";
        const rep = repeat ? " tq-n-repeat" : "";
        if (n.id === step.activeId) {
            return { cls: `tq-n-active${rep}`, sub: "▶ running", badge, title: `${n.label}: running`, edgeCls: "tq-edge-path" };
        }
        if (waiting.has(n.id)) {
            return { cls: `tq-n-wait${rep}`, sub: "waiting", badge, title: `${n.label}: waiting for a call it made`, edgeCls: "tq-edge-path" };
        }
        const shown = n.value === null ? "✓ done" : `= ${n.value}`;
        const just = n.id === justReturned ? " tq-n-just" : "";
        return { cls: `tq-n-done${just}${rep}`, sub: shown, badge, title: `${n.label}: returned${n.value === null ? "" : ` ${n.value}`}` };
    });
    const active = tree.find((n) => n.id === step.activeId);
    callTree.setDesc(`${plural(tree.length, "call")} of ${callTotal} made so far. ${active ? `Running ${active.label}.` : "No call is running."}`);
    if (step.activeId !== null && step.activeId !== undefined) callTree.reveal(step.activeId);
    else if (justReturned !== null) callTree.reveal(justReturned);
}

/* ---------------- panel: times computed (naive fib) ---------------- */

function renderCounts(step) {
    const done = step.type === "done";
    $("countsLabel").textContent = `Times Computed per Argument (${done ? "final" : "so far"})`;
    const rows = callCountsByArg(step.tree).map(({ arg, count }) => {
        const tr = htmlEl("tr", count > 1 ? "tq-row-repeat" : "");
        const th = htmlEl("th", "", `fib(${arg})`);
        th.scope = "row";
        const td = htmlEl("td", "", String(count));
        const rep = htmlEl("td", "", count > 1 ? `↻ yes, ${plural(count - 1, "extra time")}` : "no");
        tr.append(th, td, rep);
        return tr;
    });
    $("countsBody").replaceChildren(...rows);
}

/* ---------------- panel: Tower of Hanoi ---------------- */

const hanoiSvg = $("hanoiSvg");
let hanoiDiscs = new Map(); // disc -> { g, cx, y }
let hanoiTween = 0;

function cancelHanoiTween() {
    if (hanoiTween) cancelAnimationFrame(hanoiTween);
    hanoiTween = 0;
}

function mountHanoi() {
    cancelHanoiTween();
    const g = HANOI_GEOMETRY;
    const n = ctx.values[0];
    const width = g.padX * 2 + g.pegGap * HANOI_PEGS.length;
    const height = g.baseY + 40;
    hanoiSvg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const pegTop = g.baseY - (RECURSION_INFO.towerOfHanoi.limits.max + 1) * g.discHeight;
    const parts = [];
    const roles = { A: "from", B: "via", C: "to" };
    HANOI_PEGS.forEach((peg, p) => {
        const cx = g.padX + g.pegGap / 2 + p * g.pegGap;
        parts.push(svgEl("rect", { class: "tq-peg", x: cx - 4, y: pegTop, width: 8, height: g.baseY - pegTop, rx: 3 }));
        const label = svgEl("text", { class: "tq-peg-label", x: cx, y: g.baseY + 28 });
        label.textContent = `${peg} (${roles[peg]})`;
        parts.push(label);
    });
    parts.push(svgEl("rect", { class: "tq-peg-base", x: g.padX, y: g.baseY, width: width - g.padX * 2, height: 8, rx: 3 }));
    hanoiDiscs = new Map();
    for (let d = n; d >= 1; d--) {
        const w = g.minDiscWidth + (d - 1) * g.discStep;
        const grp = svgEl("g", { class: "tq-disc" });
        const rect = svgEl("rect", { class: "tq-disc-rect", x: -w / 2, y: 0, width: w, height: g.discHeight - 3, rx: 6 });
        const text = svgEl("text", { class: "tq-disc-text", x: 0, y: (g.discHeight - 3) / 2 });
        text.textContent = String(d);
        const marker = svgEl("text", { class: "tq-disc-marker", x: 0, y: -6 });
        marker.textContent = "▲";
        grp.append(rect, text, marker);
        parts.push(grp);
        hanoiDiscs.set(d, { g: grp, cx: 0, y: 0 });
    }
    hanoiSvg.replaceChildren($("hanoiSvgTitle"), $("hanoiSvgDesc"), ...parts);
}

function placeDisc(entry, cx, y) {
    entry.cx = cx;
    entry.y = y;
    entry.g.setAttribute("transform", `translate(${cx.toFixed(1)} ${y.toFixed(1)})`);
}

/** Lift, slide and drop one disc along its real move (identity animation). */
function tweenDisc(entry, to, ms) {
    cancelHanoiTween();
    const liftY = HANOI_GEOMETRY.baseY - (RECURSION_INFO.towerOfHanoi.limits.max + 1.6) * HANOI_GEOMETRY.discHeight;
    const pts = [{ x: entry.cx, y: entry.y }, { x: entry.cx, y: liftY }, { x: to.cx, y: liftY }, { x: to.cx, y: to.y }];
    const lens = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
        const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        lens.push(l);
        total += l;
    }
    if (total === 0) return;
    const start = performance.now();
    const frame = (now) => {
        const t = Math.min(1, (now - start) / ms);
        let dist = t * total;
        let i = 0;
        while (i < lens.length - 1 && dist > lens[i]) { dist -= lens[i]; i++; }
        const f = lens[i] === 0 ? 1 : Math.min(1, dist / lens[i]);
        placeDisc(entry, pts[i].x + (pts[i + 1].x - pts[i].x) * f, pts[i].y + (pts[i + 1].y - pts[i].y) * f);
        hanoiTween = t < 1 ? requestAnimationFrame(frame) : 0;
    };
    hanoiTween = requestAnimationFrame(frame);
}

function renderHanoi(step, index) {
    cancelHanoiTween();
    const n = ctx.values[0];
    const total = 2 ** n - 1;
    const moved = step.type === "move" && step.move ? step.move.disc : null;
    const animate = moved !== null && index === lastIndex + 1 && !prefersReducedMotion();
    for (const d of hanoiDiscLayout(step.pegs, HANOI_PEGS)) {
        const entry = hanoiDiscs.get(d.disc);
        if (!entry) continue;
        entry.g.setAttribute("class", d.disc === moved ? "tq-disc tq-disc-moved" : "tq-disc");
        if (animate && d.disc === moved) tweenDisc(entry, { cx: d.cx, y: d.y }, Math.min(420, Math.round(player.delay * 0.6)));
        else placeDisc(entry, d.cx, d.y);
    }
    const pegText = HANOI_PEGS.map((p) => `${p}: ${step.pegs[p].length ? step.pegs[p].join(", ") : "empty"}`).join("; ");
    $("hanoiSvgDesc").textContent = `Discs bottom to top. ${pegText}.`;
    const last = step.move ? ` · moved disc ${step.move.disc}: ${step.move.from} → ${step.move.to}` : "";
    $("hanoiReadout").textContent = `Moves: ${step.moves} of ${total} (2^${n} − 1)${last}`;
}

/* ---------------- panel: 1-D DP strip ---------------- */

const stripTable = $("stripTable");
const stripCaption = $("stripCaption");
let stripCells = [];

function mountStrip() {
    const memo = ctx.key === "fibonacciMemo";
    const n = ctx.values[0];
    $("stripLabel").textContent = memo ? "Memo (top-down cache)" : "Table dp[0..n] (bottom-up)";
    const thead = htmlEl("thead");
    const hr = htmlEl("tr");
    const corner = htmlEl("th", "", "i");
    corner.scope = "col";
    hr.append(corner);
    const br = htmlEl("tr");
    const rowHead = htmlEl("th", "", memo ? "memo[i]" : "dp[i]");
    rowHead.scope = "row";
    br.append(rowHead);
    stripCells = [];
    for (let i = 0; i <= n; i++) {
        const th = htmlEl("th", "", String(i));
        th.scope = "col";
        hr.append(th);
        const td = htmlEl("td", "tq-cell");
        const val = htmlEl("span", "tq-cell-value");
        const mark = htmlEl("span", "tq-mark");
        mark.setAttribute("aria-hidden", "true");
        const sr = htmlEl("span", "visually-hidden");
        td.append(val, mark, sr);
        br.append(td);
        stripCells.push({ td, val, mark, sr });
    }
    thead.append(hr);
    const tbody = htmlEl("tbody");
    tbody.append(br);
    stripTable.replaceChildren(stripCaption, thead, tbody);
}

const MEMO_ACTION = {
    call: "check the memo",
    "cache-hit": "cache hit: read the stored answer",
    "base-case": "base case: write the answer",
    store: "store the computed answer",
    return: "return",
};

function renderStrip(step) {
    const memo = ctx.key === "fibonacciMemo";
    const values = memo ? step.memo : step.table;
    const cur = step.type === "done" && memo ? null : step.index;
    const sources = new Set(step.sources || []);
    stripCells.forEach((c, i) => {
        const v = values[i];
        const isCur = i === cur;
        const isSrc = sources.has(i);
        const cls = ["tq-cell"];
        if (v === null) cls.push("tq-cell-empty");
        if (isCur) cls.push("tq-cell-current");
        if (isSrc) cls.push("tq-cell-source");
        c.td.className = cls.join(" ");
        c.val.textContent = v === null ? "·" : String(v);
        c.mark.textContent = isCur ? "●" : isSrc ? "○" : "";
        const words = [];
        if (v === null) words.push("empty");
        if (isCur) words.push("current cell");
        if (isSrc) words.push("source cell");
        c.sr.textContent = words.length ? `, ${words.join(", ")}` : "";
    });
    if (memo) {
        const action = MEMO_ACTION[step.type];
        stripCaption.textContent = step.type === "done"
            ? `Memo filled: ${step.computes} values computed once, ${plural(step.hits, "cache hit")}.`
            : `memo[${step.index}]: ${action}.`;
    } else {
        stripCaption.textContent = step.type === "done"
            ? `dp[${step.index}] is the answer.`
            : step.type === "init"
                ? `Base case dp[${step.index}].`
                : `dp[${step.index}] from dp[${step.index - 1}] and dp[${step.index - 2}].`;
    }
}

/* ---------------- panel: 2-D DP grid ---------------- */

const gridTable = $("gridTable");
const gridCaption = $("gridCaption");
const gridExtra = $("gridExtra");
const gridLegend = $("gridLegend");
let gridCells = [];

function mountGrid() {
    const ks = ctx.key === "knapsack01";
    let rowHeads;
    let colHeads;
    let corner;
    if (ks) {
        const [wt, val, W] = ctx.values;
        corner = "item \\ w";
        colHeads = Array.from({ length: W + 1 }, (_, w) => String(w));
        rowHeads = ["0: none", ...wt.map((w, i) => `${i + 1}: wt ${w}, val ${val[i]}`)];
        $("gridLabel").textContent = "K[i][w] = best value using items 1..i with capacity w";
    } else {
        const [a, b] = ctx.values;
        corner = "a \\ b";
        colHeads = ["∅", ...[...b].map((ch, j) => `${j + 1}: ${ch}`)];
        rowHeads = ["∅", ...[...a].map((ch, i) => `${i + 1}: ${ch}`)];
        $("gridLabel").textContent = "L[i][j] = LCS length of a[1..i] and b[1..j]";
    }
    gridLegend.querySelector(".tq-legend-ks").hidden = !ks;
    gridLegend.querySelector(".tq-legend-lcs").hidden = ks;

    const thead = htmlEl("thead");
    const hr = htmlEl("tr");
    const c0 = htmlEl("th", "tq-corner", corner);
    c0.scope = "col";
    hr.append(c0);
    for (const h of colHeads) {
        const th = htmlEl("th", "", h);
        th.scope = "col";
        hr.append(th);
    }
    thead.append(hr);
    const tbody = htmlEl("tbody");
    gridCells = rowHeads.map((h) => {
        const tr = htmlEl("tr");
        const th = htmlEl("th", "tq-row-head", h);
        th.scope = "row";
        tr.append(th);
        const row = colHeads.map(() => {
            const td = htmlEl("td", "tq-cell");
            const val = htmlEl("span", "tq-cell-value");
            const mark = htmlEl("span", "tq-mark");
            mark.setAttribute("aria-hidden", "true");
            const sr = htmlEl("span", "visually-hidden");
            td.append(val, mark, sr);
            tr.append(td);
            return { td, val, mark, sr };
        });
        tbody.append(tr);
        return row;
    });
    gridTable.replaceChildren(gridCaption, thead, tbody);
}

const DECISION_GLYPH = { "too-heavy": "⊘", skip: "✗", take: "✓", match: "=", "no-match": "≠" };
const DECISION_WORD = { "too-heavy": "too heavy", skip: "skip", take: "take", match: "letters match", "no-match": "no match" };

function renderGrid(step, index) {
    const ks = ctx.key === "knapsack01";
    const cur = step.cell;
    const srcKeys = new Set((step.sources || []).map(([r, c]) => `${r},${c}`));
    const path = new Map(tracebackCells(ctx.steps, index).map((p) => [`${p.row},${p.col}`, p.mark]));
    const curMark = ks ? step.decision : step.match === true ? "match" : step.match === false ? "no-match" : null;
    gridCells.forEach((row, r) => {
        row.forEach((c, col) => {
            const key = `${r},${col}`;
            const v = step.table[r][col];
            const isCur = Boolean(cur) && cur[0] === r && cur[1] === col;
            const isSrc = srcKeys.has(key);
            const onPath = path.has(key);
            const cls = ["tq-cell"];
            if (v === null) cls.push("tq-cell-empty");
            if (onPath) cls.push("tq-cell-path");
            if (isSrc) cls.push("tq-cell-source");
            if (isCur) cls.push("tq-cell-current");
            c.td.className = cls.join(" ");
            c.val.textContent = v === null ? "·" : String(v);
            let mark = "";
            const words = [];
            if (v === null) words.push("empty");
            if (isCur) { mark += "●"; words.push("current cell"); }
            else if (isSrc) { mark += "○"; words.push("source cell"); }
            if (onPath) { mark += "◆"; words.push("on the traceback path"); }
            const decision = isCur ? curMark : onPath ? path.get(key) : null;
            const showDecision = decision && !(onPath && !isCur && decision === "no-match");
            if (showDecision) { mark += DECISION_GLYPH[decision]; words.push(DECISION_WORD[decision]); }
            c.mark.textContent = mark;
            c.sr.textContent = words.length ? `, ${words.join(", ")}` : "";
        });
    });

    const phase = step.phase === "traceback" ? "Traceback" : step.phase === "done" ? "Done" : "Filling the table";
    gridCaption.textContent = cur ? `${phase}: ${ks ? "K" : "L"}[${cur[0]}][${cur[1]}]` : phase;

    if (ks) {
        const [wt, val] = ctx.values;
        const chosen = new Set(step.chosen);
        const checkedRows = new Set([...path.keys()].map((k) => Number(k.split(",")[0])));
        const items = wt.map((w, i) => {
            let status = "";
            if (step.phase === "done") status = chosen.has(i) ? "✓ taken" : "✗ not taken";
            else if (step.phase === "traceback") status = checkedRows.has(i + 1) ? (chosen.has(i) ? "✓ taken" : "✗ not taken") : "not checked yet";
            const li = htmlEl("li", chosen.has(i) ? "tq-item tq-item-taken" : "tq-item");
            li.textContent = `Item ${i + 1}: weight ${w}, value ${val[i]}${status ? ` — ${status}` : ""}`;
            return li;
        });
        gridExtra.replaceChildren(...items);
    } else {
        const li = htmlEl("li", "tq-item mono");
        li.textContent = step.phase === "fill"
            ? "Fill the table first; the traceback then spells out the LCS."
            : `LCS so far: "${step.sequence}"`;
        gridExtra.replaceChildren(li);
    }
}

/* ---------------- panel: greedy coins ---------------- */

function chip(text, cls = "tq-chip") {
    return htmlEl("li", cls, text);
}

function chipList(list, emptyText) {
    return list.length ? list.map((c) => chip(String(c), "tq-chip tq-chip-used")) : [chip(emptyText, "tq-chip-none text-muted text-italic")];
}

function renderCoins(step, index) {
    const amount = ctx.values[1];
    let reached = -1;
    for (let k = 0; k <= index; k++) {
        const ci = ctx.steps[k].coinIndex;
        if (ci !== null && ci !== undefined) reached = Math.max(reached, ci);
    }
    const used = new Map();
    for (const c of step.taken) used.set(c, (used.get(c) || 0) + 1);
    const items = step.coins.map((c, i) => {
        const k = used.get(c) || 0;
        const isCur = i === step.coinIndex;
        const cls = ["tq-chip"];
        if (isCur) cls.push("tq-chip-current");
        if (k > 0) cls.push("tq-chip-used");
        if (!isCur && k === 0 && i > reached && step.type !== "done") cls.push("tq-chip-untried");
        const li = htmlEl("li", cls.join(" "));
        const v = htmlEl("span", "tq-chip-value", String(c));
        const tag = htmlEl("span", "tq-chip-tag", isCur ? `▶ trying ×${k}` : i <= reached || step.type === "done" ? `×${k}` : "not tried");
        li.append(v, tag);
        return li;
    });
    $("coinList").replaceChildren(...items);
    $("coinReadout").textContent = `Amount ${amount} · remaining ${step.remaining} · ${plural(step.count, "coin")} taken`;
    $("takenList").replaceChildren(...chipList(step.taken, "none yet"));

    const verdict = $("coinVerdict");
    const compare = $("coinCompare");
    if (step.type !== "done") {
        verdict.hidden = true;
        compare.hidden = true;
        return;
    }
    verdict.hidden = false;
    verdict.className = `alert-banner tq-verdict ${step.greedyOptimal ? "alert-success" : "alert-warning"}`;
    verdict.textContent = step.greedyOptimal
        ? "✓ Greedy is optimal for this input."
        : "✗ Greedy is not optimal for this input.";
    compare.hidden = step.greedyOptimal;
    if (!step.greedyOptimal) {
        $("greedyColLabel").textContent = step.remaining === 0
            ? `Greedy: ${plural(step.count, "coin")}`
            : `Greedy: stuck with ${step.remaining} left`;
        $("greedyCol").replaceChildren(...chipList(step.taken, "no coins"));
        const opt = step.optimal;
        $("optimalColLabel").textContent = opt ? `Optimal: ${plural(opt.count, "coin")}` : "Optimal: no combination works";
        $("optimalCol").replaceChildren(...chipList(opt ? opt.coins : [], "none"));
    }
}

/* ---------------- panel: activity selection timeline ---------------- */

const actSvg = $("actSvg");
const ACT = { labelX: 4, trackL: 112, trackW: 360, statusX: 486, width: 660, top: 34, rowH: 30 };
let actRows = new Map(); // original index -> { g, status }
let actMax = 1;
let actLast = null;

function niceTick(max) {
    if (max <= 12) return 1;
    if (max <= 30) return 5;
    return 10;
}

function mountActivities() {
    const acts = ctx.steps[0].activities;
    actMax = Math.max(...acts.map((a) => a.end));
    const height = ACT.top + acts.length * ACT.rowH + 30;
    actSvg.setAttribute("viewBox", `0 0 ${ACT.width} ${height}`);
    const parts = [];
    const axisY = ACT.top + acts.length * ACT.rowH + 4;
    const tick = niceTick(actMax);
    parts.push(svgEl("line", { class: "tq-axis", x1: ACT.trackL, y1: axisY, x2: ACT.trackL + ACT.trackW, y2: axisY }));
    for (let t = 0; t <= actMax; t += tick) {
        const x = timeToX(t, actMax, ACT.trackL, ACT.trackW);
        parts.push(svgEl("line", { class: "tq-grid-line", x1: x, y1: ACT.top - 4, x2: x, y2: axisY }));
        const label = svgEl("text", { class: "tq-axis-label", x, y: axisY + 16 });
        label.textContent = String(t);
        parts.push(label);
    }
    actRows = new Map();
    acts.forEach((a, p) => {
        const y = ACT.top + p * ACT.rowH;
        const g = svgEl("g", { class: "tq-act" });
        const label = svgEl("text", { class: "tq-act-label", x: ACT.labelX, y: y + ACT.rowH / 2 });
        label.textContent = `#${a.index + 1} [${a.start}, ${a.end})`;
        const x1 = timeToX(a.start, actMax, ACT.trackL, ACT.trackW);
        const x2 = timeToX(a.end, actMax, ACT.trackL, ACT.trackW);
        const bar = svgEl("rect", { class: "tq-act-bar", x: x1, y: y + 5, width: Math.max(2, x2 - x1), height: ACT.rowH - 10, rx: 4 });
        const status = svgEl("text", { class: "tq-act-status", x: ACT.statusX, y: y + ACT.rowH / 2 });
        g.append(label, bar, status);
        parts.push(g);
        actRows.set(a.index, { g, status });
    });
    const lastLine = svgEl("line", { class: "tq-lastend", x1: 0, y1: ACT.top - 8, x2: 0, y2: axisY });
    const lastText = svgEl("text", { class: "tq-lastend-label", x: 0, y: ACT.top - 14 });
    const lastG = svgEl("g", { class: "tq-hidden" });
    lastG.append(lastLine, lastText);
    parts.push(lastG);
    actLast = { g: lastG, line: lastLine, text: lastText };
    actSvg.replaceChildren($("actSvgTitle"), $("actSvgDesc"), ...parts);
}

const ACT_STATUS = { pending: "· pending", current: "▶ considering", selected: "✓ selected" };

function renderActivities(step, index) {
    const conflicts = new Map();
    for (let k = 0; k <= index; k++) {
        const s = ctx.steps[k];
        if (s.type === "reject" && s.current !== null) conflicts.set(s.activities[s.current].index, s.conflictWith);
    }
    const summary = [];
    for (const a of step.activities) {
        const row = actRows.get(a.index);
        if (!row) continue;
        row.g.setAttribute("class", `tq-act tq-act-${a.status}`);
        const text = a.status === "rejected" ? `✗ overlaps #${conflicts.get(a.index) + 1}` : ACT_STATUS[a.status];
        row.status.textContent = text;
        summary.push(`#${a.index + 1} [${a.start}, ${a.end}) ${text.replace(/^[·▶✓✗] /, "")}`);
    }
    if (step.lastEnd === null) {
        actLast.g.setAttribute("class", "tq-hidden");
    } else {
        const x = timeToX(step.lastEnd, actMax, ACT.trackL, ACT.trackW);
        actLast.g.setAttribute("class", "tq-lastend-group");
        for (const attr of ["x1", "x2"]) actLast.line.setAttribute(attr, String(x));
        actLast.text.setAttribute("x", String(x));
        actLast.text.textContent = `lastEnd = ${step.lastEnd}`;
    }
    $("actSvgDesc").textContent = `In finish order: ${summary.join("; ")}.${step.lastEnd === null ? "" : ` Last selected finishes at ${step.lastEnd}.`}`;
}

/* ---------------- panel: N-Queens ---------------- */

const queensBoard = $("queensBoard");
const queensCaption = $("queensCaption");
let queenCells = [];
let queenRowHeads = [];

function mountQueens() {
    const n = ctx.values[0];
    const thead = htmlEl("thead");
    const hr = htmlEl("tr");
    const corner = htmlEl("th", "tq-corner", "row \\ col");
    corner.scope = "col";
    hr.append(corner);
    for (let c = 0; c < n; c++) {
        const th = htmlEl("th", "", String(c + 1));
        th.scope = "col";
        hr.append(th);
    }
    thead.append(hr);
    const tbody = htmlEl("tbody");
    queenRowHeads = [];
    queenCells = [];
    for (let r = 0; r < n; r++) {
        const tr = htmlEl("tr");
        const th = htmlEl("th", "tq-row-head", String(r + 1));
        th.scope = "row";
        tr.append(th);
        queenRowHeads.push(th);
        const row = [];
        for (let c = 0; c < n; c++) {
            const td = htmlEl("td", "tq-sq");
            const glyph = htmlEl("span", "tq-sq-glyph");
            glyph.setAttribute("aria-hidden", "true");
            const sr = htmlEl("span", "visually-hidden");
            td.append(glyph, sr);
            tr.append(td);
            row.push({ td, glyph, sr });
        }
        queenCells.push(row);
        tbody.append(tr);
    }
    queensBoard.replaceChildren(queensCaption, thead, tbody);
}

const sqText = (row, col) => `(row ${row + 1}, col ${col + 1})`;

function renderQueens(step) {
    const n = step.n;
    const cell = step.cell;
    const att = step.attacker;
    const line = new Set(attackLine(att, cell).map((s) => `${s.row},${s.col}`));
    const solved = step.type === "solution" || step.type === "done";
    let placed = 0;
    for (let r = 0; r < n; r++) {
        const current = !solved && r === step.depth;
        queenRowHeads[r].textContent = current ? `▶ ${r + 1}` : String(r + 1);
        queenRowHeads[r].className = current ? "tq-row-head tq-row-current" : "tq-row-head";
        for (let c = 0; c < n; c++) {
            const q = step.queens[r] === c;
            if (q) placed++;
            const isCell = Boolean(cell) && cell.row === r && cell.col === c;
            const isAtt = Boolean(att) && att.row === r && att.col === c;
            const cls = ["tq-sq", (r + c) % 2 ? "tq-sq-dark" : "tq-sq-light"];
            let glyph = "";
            let words = "";
            if (isAtt) { cls.push("tq-sq-attacker"); glyph = "♛!"; words = "attacking queen"; }
            else if (isCell && step.type === "conflict") { cls.push("tq-sq-conflict"); glyph = "✗"; words = "being tried, attacked"; }
            else if (isCell && step.type === "place") { cls.push("tq-sq-placed"); glyph = "♛"; words = "queen just placed, safe"; }
            else if (isCell && step.type === "backtrack") { cls.push("tq-sq-removed"); glyph = "↶"; words = "queen removed (backtrack)"; }
            else if (line.has(`${r},${c}`)) { cls.push("tq-sq-line"); glyph = "•"; words = "on the attack line"; }
            else if (q) { cls.push(solved ? "tq-sq-queen tq-sq-solved" : "tq-sq-queen"); glyph = "♛"; words = "queen"; }
            else words = "empty";
            const cellEl = queenCells[r][c];
            cellEl.td.className = cls.join(" ");
            cellEl.glyph.textContent = glyph;
            cellEl.sr.textContent = words;
        }
    }
    queensCaption.textContent = `${n} × ${n} board, ${plural(placed, "queen")} placed`;
    let note;
    if (step.type === "conflict" && att) {
        note = `${sqText(cell.row, cell.col)} is attacked by the queen at ${sqText(att.row, att.col)} along the same ${att.kind}.`;
    } else if (step.type === "place") {
        note = `${sqText(cell.row, cell.col)} is safe: no queen above shares its column or a diagonal.`;
    } else if (step.type === "backtrack") {
        note = `Queen removed from ${sqText(cell.row, cell.col)}; try the next column in row ${cell.row + 1}.`;
    } else if (step.type === "dead-end") {
        note = `Row ${step.depth + 1} has no safe column left.`;
    } else if (solved) {
        note = `Solution: ${step.queens.map((c, r) => sqText(r, c)).join(", ")}.`;
    } else {
        note = "Empty board. Rows are filled from the top.";
    }
    $("queensNote").textContent = note;
}

/* ---------------- panel: subset-sum tree ---------------- */

const subsetTree = createTreeView({
    stage: $("subsetStage"),
    svg: $("subsetSvg"),
    desc: $("subsetSvgDesc"),
    levelGap: 64,
    minGap: 44,
    radius: 17,
});
let subsetTotal = 0;

function mountSubset() {
    const final = ctx.steps.at(-1).tree;
    subsetTotal = final.length;
    subsetTree.mount(final, {
        label: (n) => String(n.sum),
        edgeLabel: (n) => (n.decision === "include" ? `+${n.item}` : n.decision === "exclude" ? `−${n.item}` : ""),
    });
}

const SUBSET_STATUS = {
    found: { cls: "tq-n-done tq-n-found", sub: "✓ found", word: "found the target" },
    pruned: { cls: "tq-n-pruned", sub: "✂ over", word: "pruned, over the target" },
    "dead-end": { cls: "tq-n-dead", sub: "⊘ dead end", word: "dead end" },
    failed: { cls: "tq-n-failed", sub: "✗ failed", word: "both choices failed" },
};

function renderSubset(step) {
    const [nums, target] = ctx.values;
    const present = new Map(step.tree.map((n) => [n.id, n]));
    const path = new Set();
    for (let id = step.nodeId; id !== null && id !== undefined;) {
        path.add(id);
        const node = present.get(id);
        id = node ? node.parentId : null;
    }
    subsetTree.update(present, (n) => {
        const st = SUBSET_STATUS[n.status];
        const isCur = n.id === step.nodeId;
        const onPath = path.has(n.id);
        const cls = [];
        if (isCur) cls.push("tq-n-active");
        else if (onPath && !st) cls.push("tq-n-wait");
        if (st) cls.push(st.cls);
        const sub = st ? st.sub : isCur ? "▶ here" : "";
        return {
            cls: cls.join(" "),
            sub,
            title: `Sum ${n.sum}${n.decision ? ` after ${n.decision === "include" ? "including" : "excluding"} ${n.item}` : " (start)"}${st ? `: ${st.word}` : ""}`,
            edgeCls: onPath ? "tq-edge-path" : "",
        };
    });
    subsetTree.setDesc(`${plural(step.tree.length, "node")} of ${subsetTotal} explored. Current sum ${step.sum}.`);
    subsetTree.reveal(step.nodeId);
    const rel = step.sum < target ? "below" : step.sum === target ? "= target ✓" : "over ✂";
    const chosen = step.chosen.map((k) => nums[k]);
    $("subsetReadout").textContent = `Sum ${step.sum} / target ${target} (${rel}) · chosen {${chosen.join(", ")}}`;
}

/* ---------------- panel registry ---------------- */

const PANELS = {
    panelStack: { render: renderStack },
    panelTree: { mount: mountCallTree, render: renderCallTree },
    panelCounts: { render: renderCounts },
    panelHanoi: { mount: mountHanoi, render: renderHanoi },
    panelStrip: { mount: mountStrip, render: renderStrip },
    panelGrid: { mount: mountGrid, render: renderGrid },
    panelCoins: { render: renderCoins },
    panelActivities: { mount: mountActivities, render: renderActivities },
    panelQueens: { mount: mountQueens, render: renderQueens },
    panelSubset: { mount: mountSubset, render: renderSubset },
};

/* ---------------- counters ---------------- */

const PHASE = { fill: "Filling the table", traceback: "Traceback", done: "Done" };

function lastReturn(step) {
    if (!step.returned) return "—";
    const node = (step.tree || []).find((n) => n.id === step.returned.id);
    return node ? `${node.label} = ${step.returned.value}` : String(step.returned.value);
}

function statsFor(step) {
    const v = ctx.values;
    switch (ctx.key) {
        case "factorial":
            return [["Calls", step.calls], ["Stack depth", step.depth], ["Max depth", step.maxDepth],
                ["Last return", step.type === "done" ? `${v[0]}! = ${ctx.result.value}` : lastReturn(step)]];
        case "fibonacciNaive": {
            const distinct = new Set(step.tree.map((n) => n.arg)).size;
            return [["Calls", step.calls], ["Repeated calls", step.calls - distinct], ["Stack depth", step.depth],
                ["Max depth", step.maxDepth], ["Last return", step.type === "done" ? `fib(${v[0]}) = ${ctx.result.value}` : lastReturn(step)]];
        }
        case "towerOfHanoi":
            return [["Moves", `${step.moves} / ${2 ** v[0] - 1}`], ["Calls", step.calls], ["Stack depth", step.depth], ["Max depth", step.maxDepth]];
        case "fibonacciMemo":
            return [["Calls", step.calls], ["Cache hits", step.hits], ["Computed once", step.computes], ["Stack depth", step.depth]];
        case "fibonacciTable":
            return [["Cells written", `${step.writes} / ${v[0] + 1}`], ["Current cell", step.index === null ? "—" : `dp[${step.index}]`], ["Recursive calls", 0]];
        case "knapsack01": {
            const total = (v[0].length + 1) * (v[2] + 1);
            const best = step.table[v[0].length][v[2]];
            return [["Phase", PHASE[step.phase]], ["Cells filled", `${step.filled} / ${total}`],
                ["Decision", step.decision ? DECISION_WORD[step.decision] : "—"],
                ["Best value K[n][W]", best === null ? "not yet" : best],
                ["Items taken", step.chosen.length ? step.chosen.map((i) => i + 1).join(", ") : "—"]];
        }
        case "lcs": {
            const total = (v[0].length + 1) * (v[1].length + 1);
            return [["Phase", PHASE[step.phase]], ["Cells filled", `${step.filled} / ${total}`],
                ["Comparison", step.match === true ? "match (=)" : step.match === false ? "no match (≠)" : "—"],
                ["LCS so far", step.phase === "fill" ? "—" : `"${step.sequence}"`]];
        }
        case "coinChange":
            return [["Amount", v[1]], ["Remaining", step.remaining], ["Coins taken", step.count],
                ["Trying coin", step.coinIndex === null ? "—" : step.coins[step.coinIndex]]];
        case "activitySelection": {
            const cur = step.current === null ? null : step.activities[step.current];
            return [["Activities", step.activities.length], ["Selected", step.selected.length],
                ["lastEnd", step.lastEnd === null ? "none" : step.lastEnd], ["Considering", cur ? `#${cur.index + 1}` : "—"]];
        }
        case "nQueens":
            return [["Current row", step.depth < step.n ? step.depth + 1 : "all placed"],
                ["Queens on board", step.queens.filter((q) => q !== null).length],
                ["Placements", step.placements], ["Conflicts", step.conflicts], ["Backtracks", step.backtracks]];
        case "subsetSum":
            return [["Sum / target", `${step.sum} / ${v[1]}`], ["Numbers decided", `${step.index} / ${v[0].length}`],
                ["Nodes explored", step.nodes], ["Branches pruned", step.prunes]];
        default:
            return [];
    }
}

const statPool = [];

function renderStats(step) {
    const rows = statsFor(step);
    while (statPool.length < rows.length) {
        const div = htmlEl("div");
        const label = htmlEl("span");
        const value = htmlEl("strong");
        div.append(label, value);
        els.statGrid.append(div);
        statPool.push({ div, label, value });
    }
    statPool.forEach((slot, i) => {
        const row = rows[i];
        slot.div.hidden = !row;
        slot.label.textContent = row ? row[0] : "";
        slot.value.textContent = row ? String(row[1]) : "";
    });
}

/* ---------------- pseudocode ---------------- */

let codeKey = "";

function updatePseudocode(step) {
    if (codeKey !== ctx.key) {
        codeKey = ctx.key;
        els.codeHeading.textContent = `Pseudocode (${ctx.demo.info.name})`;
        els.code.replaceChildren(...ctx.demo.info.pseudocode.map((line) => htmlEl("li", "", line)));
    }
    const active = step.line ?? 0;
    [...els.code.children].forEach((li, i) => li.classList.toggle("active", i + 1 === active));
}

/* ---------------- main render ---------------- */

function render(step, index, p) {
    const activeBefore = document.activeElement;
    const liveMode = p.isPlaying || suppressStepLive || !announceReady ? "off" : "polite";
    if (step !== lastRenderedStep) {
        lastRenderedStep = step;
        updatePseudocode(step);
        for (const id of ctx.demo.panels) PANELS[id].render(step, index);
        renderStats(step);
        els.stepMessage.setAttribute("aria-live", liveMode);
        els.stepMessage.textContent = step.message;
        lastIndex = index;
    } else {
        els.stepMessage.setAttribute("aria-live", liveMode);
    }

    els.counter.textContent = `Step ${index + 1} / ${p.length}`;
    els.progress.max = String(Math.max(0, p.length - 1));
    els.progress.value = String(index);
    els.progress.disabled = p.length <= 1;
    els.progress.setAttribute("aria-valuetext", `Step ${index + 1} of ${p.length}: ${step.message}`);

    if (p.isPlaying) {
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

    window.DSA_UI?.rescueFocus?.(activeBefore, els.playBtn, els.stepFwdBtn, els.stepBackBtn, els.resetBtn, els.runBtn);
}

/* ---------------- demo selection & running ---------------- */

const PROP_LABELS = { best: "Best", average: "Average", worst: "Worst", space: "Space", calls: "Calls", moves: "Moves", note: "Note" };

function showDemo(key) {
    const demo = DEMOS[key];
    for (const el of document.querySelectorAll(".tq-inputs")) el.hidden = el.dataset.demo !== key;
    for (const id of PANEL_IDS) $(id).hidden = !demo.panels.includes(id);
    els.inputHint.textContent = demo.hint;
    els.techName.textContent = `${demo.technique}: ${demo.info.name}`;
    els.techSummary.textContent = demo.info.summary;
    els.playerTitle.textContent = `${demo.info.name}: Step-by-Step`;
    els.techProps.replaceChildren(...Object.entries(demo.info.complexity).map(([k, v]) => {
        const item = htmlEl("div", "prop-item");
        item.append(htmlEl("div", "prop-label", PROP_LABELS[k] || k), htmlEl("div", "prop-value", v));
        return item;
    }));
}

function readInputs(demo) {
    const values = [];
    for (const f of demo.fields) {
        const r = f.parse($(f.id).value);
        if (!r.ok) return { ok: false, error: r.error, field: f.id };
        values.push(r.value);
    }
    return { ok: true, values };
}

function loadRun(key, values, result, { autoPlay }) {
    const demo = DEMOS[key];
    // Pause first: pause() re-renders the current step, which must still see the old ctx.
    // (load() also pauses, but only after ctx and the panels have been swapped.)
    player.pause();
    cancelHanoiTween();
    ctx = { key, demo, values, result, steps: result.steps };
    for (const id of demo.panels) PANELS[id].mount?.();
    lastRenderedStep = null;
    lastIndex = -1;
    suppressStepLive = true;
    player.load(result.steps);
    suppressStepLive = false;
    if (autoPlay && result.steps.length > 1 && !prefersReducedMotion()) player.play();
}

/** Parse the current demo's fields, run the real algorithm, and load its recorded steps. */
function runCurrent({ autoPlay = true, silent = false } = {}) {
    const key = els.demoSelect.value;
    const demo = DEMOS[key];
    const parsed = readInputs(demo);
    if (!parsed.ok) {
        notify(parsed.error, "error", parsed.field);
        $(parsed.field).focus();
        return false;
    }
    const result = demo.info.run(...parsed.values);
    if (!result.ok) {
        const field = demo.fields[0].id;
        notify(result.error, "error", field);
        $(field).focus();
        return false;
    }
    loadRun(key, parsed.values, result, { autoPlay });
    if (!silent) {
        const how = autoPlay && !prefersReducedMotion() ? "Playing" : "Ready: press Play or Step";
        notify(`${demo.info.name}: ${plural(result.steps.length, "step")} recorded. ${how}.`, "success");
    }
    return true;
}

function onDemoChange() {
    const key = els.demoSelect.value;
    showDemo(key);
    notify("");
    const demo = DEMOS[key];
    const parsed = readInputs(demo);
    if (!parsed.ok || !demo.info.run(...parsed.values).ok) {
        // Never leave the new demo's panels showing the previous demo's run.
        for (const f of demo.fields) $(f.id).value = $(f.id).defaultValue;
        runCurrent({ autoPlay: false, silent: true });
        notify(`${parsed.ok ? "The saved input was not valid." : parsed.error} The default input was loaded instead.`, "warning");
        return;
    }
    if (!runCurrent({ autoPlay: false, silent: true })) return;
    notify(`${DEMOS[key].info.name} loaded with the current input: ${plural(player.length, "step")}. Press Play or Step.`, "info");
}

function isDrawerOpen() {
    return Boolean(document.getElementById("sideNavbar")?.classList.contains("active"));
}

const playerControls = {
    toggle() {
        if (isDrawerOpen() || player.length <= 1) return;
        player.toggle();
    },
    pause() {
        if (!isDrawerOpen()) player.pause();
    },
    next() {
        if (!isDrawerOpen()) player.next();
    },
    prev() {
        if (!isDrawerOpen()) player.prev();
    },
    reset() {
        if (!isDrawerOpen()) player.reset();
    },
};

/* ---------------- static content ---------------- */

function fillLimits() {
    for (const demo of Object.values(DEMOS)) {
        for (const f of demo.fields) {
            const span = document.querySelector(`label[for="${f.id}"] .tq-limit`);
            if (span) span.textContent = f.limit;
        }
    }
}

function fillComplexityTable() {
    const rows = Object.values(DEMOS).map((demo) => {
        const cx = demo.info.complexity;
        const tr = htmlEl("tr");
        const tech = htmlEl("td", "tq-cx-tech", demo.technique);
        const name = htmlEl("th", "", demo.info.name);
        name.scope = "row";
        const notes = [cx.calls && `Calls: ${cx.calls}.`, cx.moves && `Moves: ${cx.moves}.`, cx.note].filter(Boolean).join(" ");
        tr.append(tech, name, htmlEl("td", "", cx.best), htmlEl("td", "", cx.average), htmlEl("td", "", cx.worst),
            htmlEl("td", "", cx.space), htmlEl("td", "tq-cx-note", notes || "—"));
        return tr;
    });
    els.cxTable.replaceChildren(...rows);
}

/* ---------------- event bindings ---------------- */

els.runForm.addEventListener("submit", (e) => {
    e.preventDefault();
    runCurrent();
});
els.demoSelect.addEventListener("change", onDemoChange);
els.defaultsBtn.addEventListener("click", () => {
    for (const f of DEMOS[els.demoSelect.value].fields) {
        const input = $(f.id);
        input.value = input.defaultValue;
    }
    runCurrent({ autoPlay: false, silent: true });
    notify("Default input restored. Press Play or Step.", "info");
});

els.playBtn.addEventListener("click", () => playerControls.toggle());
els.stepFwdBtn.addEventListener("click", () => {
    player.pause();
    player.next();
});
els.stepBackBtn.addEventListener("click", () => player.prev());
els.resetBtn.addEventListener("click", () => player.reset());
els.speed.addEventListener("change", () => player.setSpeed(Number(els.speed.value)));
els.progress.addEventListener("input", () => {
    const target = Number(els.progress.value);
    player.pause();
    player.goTo(target);
});

bindPlayerKeys(document, playerControls);

/* ---------------- start ---------------- */

fillLimits();
fillComplexityTable();
showDemo(els.demoSelect.value);
runCurrent({ autoPlay: false, silent: true });
announceReady = true;
els.stepMessage.setAttribute("aria-live", "polite");
