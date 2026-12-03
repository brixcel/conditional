// learn.html helpers (C28): URL topic parsing, topic index, lesson/quiz view models,
// and the content/topics.json <-> pages <-> shared.js nav mapping.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
    isValidTopicId, parseTopicParam, contentPaths, topicHref, safePageHref, availabilityFromStatus,
    normalizeTopics, buildTopicIndex, topicProgress, buildLessonView, formatLessonErrors,
    salvageBank, difficultyCounts, difficultyOptions, countOptions, defaultCount, quizSeed,
    answerControl, readAnswer, feedbackView, feedbackAnnouncement, summaryView, progressNotice,
    tabKeyTarget, LEVELS,
} from "../src/learn/learn-view.js";
import { prepareQuiz, grade, validateBank } from "../src/quiz/quiz.js";
import { createProgressStore, DEFAULT_KEY } from "../src/quiz/progress.js";
import { validateLesson } from "../src/learn/lesson.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, rel), "utf8"));
const readText = (rel) => readFileSync(join(ROOT, rel), "utf8");
const jsonIds = (dir) => readdirSync(join(ROOT, dir)).filter((f) => f.endsWith(".json") && !f.startsWith("_")).map((f) => f.slice(0, -5)).sort();

function memoryStorage() {
    const data = new Map();
    return {
        getItem: (k) => (data.has(k) ? data.get(k) : null),
        setItem: (k, v) => { data.set(k, String(v)); },
        removeItem: (k) => { data.delete(k); },
        data,
    };
}

/* ------------------------------------------------------------------ */
/* URL parsing and paths                                               */
/* ------------------------------------------------------------------ */

test("parseTopicParam: no topic or an empty topic shows the index", () => {
    assert.deepEqual(parseTopicParam(""), { kind: "index" });
    assert.deepEqual(parseTopicParam("?"), { kind: "index" });
    assert.deepEqual(parseTopicParam("?topic="), { kind: "index" });
    assert.deepEqual(parseTopicParam("?other=1"), { kind: "index" });
    assert.deepEqual(parseTopicParam(undefined), { kind: "index" });
});

test("parseTopicParam: accepts only ids matching ^[a-z0-9-]+$", () => {
    assert.deepEqual(parseTopicParam("?topic=stack"), { kind: "topic", id: "stack" });
    assert.deepEqual(parseTopicParam("?topic=red-black-tree&x=1"), { kind: "topic", id: "red-black-tree" });
    for (const bad of ["../package", "..%2Fpackage", "a/b", "a%5Cb", "Stack", "stack.json", "%2e%2e", "stack%00",
        "stack ", "http://evil.example/x", "<script>", "stack#x", "x".repeat(65)]) {
        const r = parseTopicParam(`?topic=${bad}`);
        assert.equal(r.kind, "invalid", `"${bad}" should be rejected`);
        assert.ok(r.raw.length <= 61);
    }
});

test("contentPaths / topicHref only build paths for safe ids", () => {
    assert.deepEqual(contentPaths("stack"), { lesson: "content/lessons/stack.json", quiz: "content/quizzes/stack.json" });
    assert.equal(contentPaths("../x"), null);
    assert.equal(contentPaths(""), null);
    assert.equal(contentPaths(42), null);
    assert.equal(topicHref("heap"), "learn.html?topic=heap");
    assert.equal(topicHref("a b"), null);
    assert.equal(isValidTopicId("x".repeat(64)), true);
    assert.equal(isValidTopicId("x".repeat(65)), false);
});

test("safePageHref rejects anything but a root-level .html file", () => {
    assert.equal(safePageHref("sorting.html"), "sorting.html");
    for (const bad of ["javascript:alert(1)", "https://x.example/a.html", "../a.html", "a/b.html", "Stack.html", "a.htm", "", null, 3]) {
        assert.equal(safePageHref(bad), null, String(bad));
    }
});

test("availabilityFromStatus", () => {
    assert.equal(availabilityFromStatus(200), true);
    assert.equal(availabilityFromStatus(204), true);
    assert.equal(availabilityFromStatus(404), false);
    assert.equal(availabilityFromStatus(410), false);
    assert.equal(availabilityFromStatus(405), null);
    assert.equal(availabilityFromStatus(500), null);
    assert.equal(availabilityFromStatus(undefined), null);
});

/* ------------------------------------------------------------------ */
/* Topic index                                                         */
/* ------------------------------------------------------------------ */

test("normalizeTopics drops and reports malformed entries", () => {
    const { topics, errors } = normalizeTopics({
        topics: [
            { id: "stack", title: "Stack", page: "stack.html", category: "Linear" },
            { id: "stack", title: "Dup", page: "stack.html" },
            { id: "../x", title: "Bad", page: "x.html" },
            { id: "ok", title: "", page: "ok.html" },
            { id: "evil", title: "Evil", page: "javascript:alert(1)" },
            "nope",
            { id: "nocat", title: "No category", page: "nocat.html" },
        ],
    });
    assert.deepEqual(topics.map((t) => t.id), ["stack", "nocat"]);
    assert.equal(topics[1].category, "Other");
    assert.equal(errors.length, 5);
    assert.equal(normalizeTopics(null).errors.length, 1);
    assert.equal(normalizeTopics({ topics: "x" }).topics.length, 0);
});

test("buildTopicIndex groups by category and reads progress from the real store", () => {
    const store = createProgressStore(memoryStorage(), { key: DEFAULT_KEY });
    store.recordAttempt("stack", { score: 6, total: 10, date: "2026-11-01" });
    store.recordAttempt("stack", { score: 9, total: 10, date: "2026-11-02" });
    store.markLessonViewed("stack", "2026-11-02");
    const { topics } = normalizeTopics(readJson("content/topics.json"));
    const groups = buildTopicIndex(topics, { stack: { lesson: true, quiz: true }, heap: { lesson: false, quiz: null } }, store);

    assert.equal(groups[0].category, "Linear Structures");
    const all = groups.flatMap((g) => g.topics);
    assert.equal(all.length, topics.length);
    const stack = all.find((t) => t.id === "stack");
    assert.deepEqual(
        { lesson: stack.lesson, quiz: stack.quiz, best: stack.best, attempts: stack.attempts, mastered: stack.mastered, viewed: stack.viewed, href: stack.href, page: stack.page },
        { lesson: "yes", quiz: "yes", best: { percent: 90, score: 9, total: 10 }, attempts: 2, mastered: true, viewed: true, href: "learn.html?topic=stack", page: "stack.html" },
    );
    const heap = all.find((t) => t.id === "heap");
    assert.equal(heap.lesson, "no");
    assert.equal(heap.quiz, "unknown");
    assert.equal(heap.best, null);
    assert.equal(heap.mastered, false);
    assert.equal(all.find((t) => t.id === "graph").lesson, "unknown");
});

test("topicProgress tolerates a missing or throwing store", () => {
    const blank = { best: null, attempts: 0, mastered: false, viewed: false };
    assert.deepEqual(topicProgress(null, "stack"), blank);
    const boom = () => { throw new Error("x"); };
    assert.deepEqual(topicProgress({ bestScore: boom, attempts: boom, isMastered: boom, hasViewedLesson: boom }, "stack"), blank);
});

test("mastery uses 80%: 79% is not mastered, 80% is", () => {
    const store = createProgressStore(memoryStorage());
    store.recordAttempt("a", { score: 79, total: 100 });
    assert.equal(topicProgress(store, "a").mastered, false);
    store.recordAttempt("a", { score: 4, total: 5 });
    assert.equal(topicProgress(store, "a").mastered, true);
});

test("progress survives a reload (new store on the same storage) under DEFAULT_KEY", () => {
    const storage = memoryStorage();
    createProgressStore(storage, { key: DEFAULT_KEY }).recordAttempt("stack", { score: 7, total: 10 });
    assert.equal(DEFAULT_KEY, "ursac-dsa-progress");
    assert.ok(storage.data.has("ursac-dsa-progress"));
    assert.equal(topicProgress(createProgressStore(storage, { key: DEFAULT_KEY }), "stack").best.percent, 70);
});

/* ------------------------------------------------------------------ */
/* Lesson view model                                                   */
/* ------------------------------------------------------------------ */

for (const id of jsonIds("content/lessons")) {
    test(`buildLessonView(${id}.json) keeps every section of the real lesson`, () => {
        const lesson = readJson(`content/lessons/${id}.json`);
        const v = buildLessonView(lesson, id);
        assert.equal(v.id, id);
        assert.equal(v.title, lesson.title);
        assert.equal(v.summary, lesson.summary);
        assert.equal(v.page, lesson.page);
        assert.deepEqual(v.objectives, lesson.objectives);
        assert.deepEqual(v.levels.map((l) => l.key), LEVELS.map((l) => l.key));
        for (const l of v.levels) assert.deepEqual(l.paragraphs, lesson.levels[l.key]);
        assert.deepEqual(v.pseudocode.map((p) => p.lines), lesson.pseudocode.map((p) => p.lines));
        assert.deepEqual(v.complexity.map((c) => c.key), Object.keys(lesson.complexity));
        assert.equal(v.applications.length, lesson.applications.length);
        assert.equal(v.misconceptions.length, lesson.misconceptions.length);
        assert.equal(v.tryIt.length, lesson.tryIt.length);
        assert.deepEqual(v.references, lesson.references ?? []);
        // The client-side validator (no ctx) must accept every committed lesson.
        assert.deepEqual(formatLessonErrors(validateLesson(lesson, { fileName: `${id}.json` })), []);
    });
}

test("buildLessonView: sorting shows Stable / In place columns, stack does not", () => {
    assert.equal(buildLessonView(readJson("content/lessons/sorting.json")).showStable, true);
    assert.equal(buildLessonView(readJson("content/lessons/sorting.json")).showInPlace, true);
    assert.equal(buildLessonView(readJson("content/lessons/stack.json")).showStable, false);
});

test("buildLessonView survives garbage and keeps only well-typed parts", () => {
    for (const junk of [null, undefined, 3, "x", [], {}]) {
        const v = buildLessonView(junk, "stack");
        assert.equal(v.id, "stack");
        assert.equal(v.title, "Untitled lesson");
        assert.equal(v.levels.length, 3);
        assert.deepEqual(v.objectives, []);
        assert.equal(v.page, null);
    }
    const v = buildLessonView({
        id: "../x", title: 7, page: "javascript:alert(1)",
        objectives: ["Students can trace it.", 5, null, "  "],
        levels: { beginner: "not an array", advanced: ["Para one."] },
        pseudocode: [{ name: "", lines: ["    indented", 3] }, { name: "empty", lines: [] }, "x"],
        complexity: { push: { best: "O(1)" }, bad: "O(1)" },
        misconceptions: [{ mistake: "m" }, { mistake: "Mistake", correction: "Correction" }],
        tryIt: [{ label: "L", action: "A", input: 5 }],
        prerequisites: ["stack", "Bad Id", "../x"],
        reviewed: { by: "", date: "2026-01-01" },
    }, "fallback");
    assert.equal(v.id, "fallback");
    assert.equal(v.page, null);
    assert.deepEqual(v.objectives, ["Students can trace it."]);
    assert.deepEqual(v.levels.map((l) => l.paragraphs.length), [0, 0, 1]);
    assert.deepEqual(v.pseudocode, [{ name: "Pseudocode", lines: ["    indented"] }]);
    assert.deepEqual(v.complexity.map((c) => [c.key, c.best, c.worst]), [["push", "O(1)", "—"]]);
    assert.equal(v.misconceptions.length, 1);
    assert.deepEqual(v.tryIt, [{ label: "L", action: "A", input: "", expect: "" }]);
    assert.deepEqual(v.prerequisites, ["stack"]);
    assert.equal(v.reviewed, null);
});

test("formatLessonErrors turns validator errors into one-line strings", () => {
    const lines = formatLessonErrors(validateLesson({ id: "stack" }, { fileName: "stack.json" }));
    assert.ok(lines.length > 0);
    assert.ok(lines.every((l) => typeof l === "string" && / at /.test(l)));
    assert.deepEqual(formatLessonErrors(null), []);
});

/* ------------------------------------------------------------------ */
/* Quiz view model                                                     */
/* ------------------------------------------------------------------ */

const banks = jsonIds("content/quizzes").map((id) => [id, readJson(`content/quizzes/${id}.json`)]);

test("salvageBank passes a valid bank through untouched", () => {
    for (const [id, bank] of banks) {
        const s = salvageBank(bank, id);
        assert.equal(s.bank, bank);
        assert.deepEqual(s.errors, []);
    }
});

test("salvageBank keeps the valid questions of a broken bank", () => {
    const bank = structuredClone(readJson("content/quizzes/stack.json"));
    const total = bank.questions.length;
    bank.extra = 1;                          // bank-level error
    bank.questions[0].answer = "not a choice";
    bank.questions[1].explanation = "short";
    bank.questions.push(structuredClone(bank.questions[2])); // duplicate id
    const s = salvageBank(bank, "stack");
    assert.ok(s.errors.length >= 4);
    assert.equal(s.bank.questions.length, total - 2);
    assert.equal(s.dropped, 3);
    assert.equal(validateBank(s.bank).ok, true);
    assert.ok(prepareQuiz(s.bank, { seed: 1 }).questions.length > 0);

    assert.equal(salvageBank(null, "stack").bank, null);
    assert.equal(salvageBank({ id: "x", title: "X", reviewed: null, questions: [{}] }, "x").bank, null);
    // A broken bank id falls back to the (validated) topic id.
    const noId = structuredClone(readJson("content/quizzes/stack.json"));
    noId.id = "Bad Id";
    assert.equal(salvageBank(noId, "stack").bank.id, "stack");
});

test("difficultyCounts / difficultyOptions / countOptions / defaultCount", () => {
    const bank = readJson("content/quizzes/stack.json");
    const c = difficultyCounts(bank);
    assert.equal(c.all, bank.questions.length);
    assert.equal(c.easy + c.medium + c.hard, c.all);
    const opts = difficultyOptions(bank);
    assert.equal(opts[0].value, "all");
    assert.ok(opts.every((o) => o.count > 0));
    assert.deepEqual(difficultyOptions({ questions: [{ difficulty: "easy" }] }).map((o) => o.value), ["all", "easy"]);

    assert.deepEqual(countOptions(16).map((o) => o.value), [5, 10, 15, 16]);
    assert.deepEqual(countOptions(10).map((o) => o.value), [5, 10]);
    assert.deepEqual(countOptions(3).map((o) => o.value), [3]);
    assert.deepEqual(countOptions(0), []);
    assert.equal(defaultCount(16), 10);
    assert.equal(defaultCount(10), 10);
    assert.equal(defaultCount(4), 4);
    assert.equal(defaultCount(0), 0);
});

test("quizSeed: each attempt gets a different question order, the same attempt the same order", () => {
    const bank = readJson("content/quizzes/stack.json");
    const order = (n, salt) => prepareQuiz(bank, { seed: quizSeed("stack", n, salt) }).questions.map((q) => q.id).join(",");
    assert.equal(order(1, ""), order(1, ""));
    const orders = new Set([1, 2, 3, 4, 5].map((n) => order(n, "")));
    assert.equal(orders.size, 5);
    assert.notEqual(order(51, "2026-11-01T00:00:00Z"), order(51, "2026-11-02T00:00:00Z"));
});

test("answerControl picks radio / checkbox / text by type", () => {
    assert.equal(answerControl({ type: "mcq", choices: ["a", "b"] }).kind, "radio");
    assert.equal(answerControl({ type: "complexity", choices: ["O(1)", "O(n)"] }).kind, "radio");
    assert.deepEqual(answerControl({ type: "truefalse", choices: ["True", "False"] }).choices, ["True", "False"]);
    assert.equal(answerControl({ type: "multi", choices: ["a", "b"] }).kind, "checkbox");
    assert.equal(answerControl({ type: "predict" }).kind, "text");
    assert.match(answerControl({ type: "predict", format: "list" }).instructions, /commas/);
    assert.equal(answerControl(null).kind, "radio");
});

test("readAnswer returns null for no input and the grade() shape otherwise", () => {
    const mcq = { type: "mcq", choices: ["a", "b"] };
    assert.equal(readAnswer(mcq, {}), null);
    assert.equal(readAnswer(mcq, { checked: [1] }), 1);
    assert.equal(readAnswer({ type: "multi", choices: ["a", "b", "c"] }, { checked: [2, 0, 2] }).join(), "0,2");
    assert.equal(readAnswer({ type: "multi" }, { checked: [] }), null);
    assert.equal(readAnswer({ type: "predict" }, { text: "   " }), null);
    assert.equal(readAnswer({ type: "predict" }, { text: " 3, 5 " }), "3, 5");
    assert.equal(readAnswer(mcq, { checked: [-1, "x"] }), null);
});

for (const [id, bank] of banks) {
    test(`${id}: the right answer entered through readAnswer grades correct, a wrong one does not`, () => {
        const quiz = prepareQuiz(bank, { seed: quizSeed(id, 1) });
        for (const q of quiz.questions) {
            const control = answerControl(q);
            let right;
            let wrong;
            if (control.kind === "text") {
                right = readAnswer(q, { text: Array.isArray(q.answer) ? q.answer[0] : q.answer });
                wrong = readAnswer(q, { text: "definitely not the answer" });
            } else if (control.kind === "checkbox") {
                right = readAnswer(q, { checked: q.answerIndices });
                const others = q.choices.map((_, i) => i).filter((i) => !q.answerIndices.includes(i));
                wrong = readAnswer(q, { checked: others.length ? others : q.answerIndices.slice(1) });
            } else {
                right = readAnswer(q, { checked: [q.answerIndex] });
                wrong = readAnswer(q, { checked: [(q.answerIndex + 1) % q.choices.length] });
            }
            const r = grade(q, right);
            assert.equal(r.correct, true, `${q.id} right answer`);
            if (wrong !== null) assert.equal(grade(q, wrong).correct, false, `${q.id} wrong answer`);

            const fv = feedbackView(q, grade(q, wrong));
            assert.equal(fv.correct, false);
            assert.ok(fv.explanation.length >= 20);
            assert.ok(fv.answerLine.includes(r.expected));
            assert.match(feedbackAnnouncement(fv), /^Not quite\./);
            assert.match(feedbackAnnouncement(feedbackView(q, r)), /^Correct\./);
        }
    });
}

test("summaryView and progressNotice", () => {
    const s = summaryView({ correct: 7, total: 10, percent: 70 }, { best: { percent: 90, score: 9, total: 10 }, attempts: 3, mastered: true });
    assert.equal(s.score, "7 / 10 correct (70%)");
    assert.equal(s.best, "Best score: 90% (9 / 10)");
    assert.equal(s.attempts, "Attempts: 3");
    assert.equal(s.mastered, true);
    assert.match(summaryView({ correct: 0, total: 1, percent: 0 }, null).best, /none yet/);

    assert.equal(progressNotice(null), null);
    assert.equal(progressNotice(undefined), null);
    for (const p of ["unavailable", "quota", "corrupt", "version", "something-new"]) {
        assert.ok(typeof progressNotice(p) === "string" && progressNotice(p).length > 20, p);
    }
    assert.match(progressNotice("quota"), /full/);
});

test("the store reports a problem when storage is unavailable and the page still gets in-memory progress", () => {
    const blocked = { getItem() { throw new Error("SecurityError"); }, setItem() { throw new Error("SecurityError"); } };
    for (const storage of [null, blocked]) {
        const store = createProgressStore(storage, { key: DEFAULT_KEY });
        assert.equal(store.problem, "unavailable");
        assert.equal(store.recordAttempt("stack", { score: 3, total: 4 }).saved, false);
        assert.equal(topicProgress(store, "stack").best.percent, 75);
        assert.ok(progressNotice(store.problem));
    }
});

test("tabKeyTarget implements the WAI-ARIA tabs arrow/Home/End model with wrapping", () => {
    assert.equal(tabKeyTarget("ArrowRight", 0, 3), 1);
    assert.equal(tabKeyTarget("ArrowRight", 2, 3), 0);
    assert.equal(tabKeyTarget("ArrowLeft", 0, 3), 2);
    assert.equal(tabKeyTarget("ArrowLeft", 2, 3), 1);
    assert.equal(tabKeyTarget("Home", 2, 3), 0);
    assert.equal(tabKeyTarget("End", 0, 3), 2);
    assert.equal(tabKeyTarget("Enter", 0, 3), null);
    assert.equal(tabKeyTarget("ArrowDown", 0, 3), null);
    assert.equal(tabKeyTarget("ArrowRight", 0, 0), null);
});

/* ------------------------------------------------------------------ */
/* content/topics.json <-> pages <-> nav                              */
/* ------------------------------------------------------------------ */

function navHrefs() {
    const src = readText("shared.js");
    const start = src.indexOf("navCategories = [");
    assert.ok(start !== -1, "navCategories not found in shared.js");
    let depth = 0;
    let end = -1;
    for (let i = src.indexOf("[", start); i < src.length; i++) {
        if (src[i] === "[") depth++;
        else if (src[i] === "]" && --depth === 0) { end = i; break; }
    }
    return [...src.slice(start, end + 1).matchAll(/\bhref\s*:\s*["']([^"']+)["']/g)].map((m) => m[1]);
}

const topicsJson = readJson("content/topics.json");
const { topics, errors: topicErrors } = normalizeTopics(topicsJson);

test("content/topics.json is well-formed", () => {
    assert.deepEqual(topicErrors, []);
    assert.equal(topics.length, topicsJson.topics.length);
});

test("every topic maps to an existing page that is in the shared.js nav", () => {
    const nav = new Set(navHrefs());
    const problems = [];
    for (const t of topics) {
        if (!existsSync(join(ROOT, t.page))) problems.push(`${t.id}: ${t.page} does not exist`);
        if (!nav.has(t.page)) problems.push(`${t.id}: ${t.page} is not in navCategories`);
        if (`${t.id}.html` !== t.page) problems.push(`${t.id}: page should be ${t.id}.html`);
    }
    assert.deepEqual(problems, []);
});

test("every module page in the nav has a topic (except the overview and learn pages)", () => {
    const pages = new Set(topics.map((t) => t.page));
    const missing = navHrefs().filter((h) => !["index.html", "learn.html"].includes(h) && !pages.has(h));
    assert.deepEqual(missing, [], `nav pages with no entry in content/topics.json: ${missing.join(", ")}`);
});

test("every lesson and quiz file belongs to a topic, and lessons point at that topic's page", () => {
    const ids = new Set(topics.map((t) => t.id));
    const orphans = [...jsonIds("content/lessons"), ...jsonIds("content/quizzes")].filter((id) => !ids.has(id));
    assert.deepEqual(orphans, [], `content files with no topic (they would not appear on the index): ${orphans.join(", ")}`);
    for (const id of jsonIds("content/lessons")) {
        assert.equal(readJson(`content/lessons/${id}.json`).page, topics.find((t) => t.id === id).page, id);
    }
});

/* ------------------------------------------------------------------ */
/* Static checks on the page and controller                            */
/* ------------------------------------------------------------------ */

const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/[^\n]*/g, "$1");

test("learn-page.js builds DOM safely (no innerHTML, inline styles, eval or dialogs)", () => {
    const src = stripComments(readText("src/pages/learn-page.js"));
    assert.doesNotMatch(src, /\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write/);
    assert.doesNotMatch(src, /\.style\b|setAttribute\(\s*["']style["']/);
    assert.doesNotMatch(src, /\beval\s*\(|new\s+Function\s*\(/);
    assert.doesNotMatch(src, /(?<![\w$.])(alert|confirm|prompt)\s*\(/);
    // Fetch paths only come from contentPaths() or fixed strings.
    const fetches = [...src.matchAll(/fetch(Json)?\(\s*([^,)]+)/g)].map((m) => m[2].trim());
    for (const arg of fetches) assert.match(arg, /^(path|paths\.(lesson|quiz)|"content\/topics\.json")$/, `unexpected fetch argument ${arg}`);
});

test("learn.html loads main.css, shared.js and the module controller, with no inline styles", () => {
    const html = readText("learn.html");
    assert.match(html, /<link rel="stylesheet" href="main\.css">/);
    assert.match(html, /<script src="shared\.js"><\/script>/);
    assert.match(html, /<script type="module" src="src\/pages\/learn-page\.js"><\/script>/);
    assert.doesNotMatch(html, /\sstyle\s*=/i);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
});
