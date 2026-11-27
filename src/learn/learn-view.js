/**
 * View-model helpers for learn.html (lessons + quizzes). Pure and DOM-free so the
 * logic the page depends on runs in Node tests; src/pages/learn-page.js only turns
 * these plain objects into DOM nodes.
 *
 * Safety rules enforced here:
 *   - a topic id from the URL must match TOPIC_ID_RE before it is used in a fetch
 *     path, so "?topic=../x" or "?topic=a/b" can never reach another file;
 *   - a page link from content JSON must match PAGE_RE (a root-level .html file),
 *     so content can never produce a javascript: or off-site href;
 *   - every builder tolerates malformed input (wrong types, missing keys) and
 *     returns only well-typed fields, so an invalid lesson still renders what is safe.
 */
import { validateBank, DIFFICULTIES, correctAnswerText } from "../quiz/quiz.js";

export const TOPIC_ID_RE = /^[a-z0-9-]+$/;
export const MAX_TOPIC_ID_LENGTH = 64;
export const PAGE_RE = /^[a-z0-9-]+\.html$/;
export const MASTERY_PERCENT = 80;

export const LEVELS = Object.freeze([
    Object.freeze({ key: "beginner", label: "Beginner" }),
    Object.freeze({ key: "intermediate", label: "Intermediate" }),
    Object.freeze({ key: "advanced", label: "Advanced" }),
]);

export const DIFFICULTY_LABELS = Object.freeze({ easy: "Easy", medium: "Medium", hard: "Hard" });

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v) => (typeof v === "string" ? v.trim() : "");
const strList = (v) => (Array.isArray(v) ? v.map(str).filter((s) => s !== "") : []);

/* ------------------------------------------------------------------ */
/* Topic ids, URLs and paths                                           */
/* ------------------------------------------------------------------ */

export function isValidTopicId(id) {
    return typeof id === "string" && id.length > 0 && id.length <= MAX_TOPIC_ID_LENGTH && TOPIC_ID_RE.test(id);
}

/**
 * Read the `topic` query parameter.
 * @param {string} search  location.search, e.g. "?topic=stack"
 * @returns {{ kind: "index" } | { kind: "topic", id: string } | { kind: "invalid", raw: string }}
 *   `raw` is cut to 60 characters; the page shows it with textContent only.
 */
export function parseTopicParam(search) {
    let raw = null;
    try {
        raw = new URLSearchParams(typeof search === "string" ? search : "").get("topic");
    } catch {
        raw = null;
    }
    if (raw === null || raw === "") return { kind: "index" };
    if (isValidTopicId(raw)) return { kind: "topic", id: raw };
    return { kind: "invalid", raw: raw.length > 60 ? `${raw.slice(0, 60)}…` : raw };
}

/** Fetch paths for a topic, or null if the id is not safe to use in a path. */
export function contentPaths(id) {
    if (!isValidTopicId(id)) return null;
    return { lesson: `content/lessons/${id}.json`, quiz: `content/quizzes/${id}.json` };
}

/** learn.html link for a topic, or null for an unsafe id. */
export function topicHref(id) {
    return isValidTopicId(id) ? `learn.html?topic=${id}` : null;
}

/** A root-level page file name that is safe to use as an href, or null. */
export function safePageHref(page) {
    return typeof page === "string" && PAGE_RE.test(page) ? page : null;
}

/**
 * Map an HTTP status from an existence check to available / missing / unknown.
 * @returns {true | false | null}
 */
export function availabilityFromStatus(status) {
    if (!Number.isInteger(status)) return null;
    if (status >= 200 && status < 300) return true;
    if (status === 404 || status === 410) return false;
    return null;
}

/* ------------------------------------------------------------------ */
/* Topic index                                                         */
/* ------------------------------------------------------------------ */

/**
 * Validate content/topics.json. Bad entries are dropped and reported, never thrown.
 * @returns {{ topics: {id, title, page, category}[], errors: string[] }}
 */
export function normalizeTopics(json) {
    const errors = [];
    const topics = [];
    if (!isPlainObject(json) || !Array.isArray(json.topics)) {
        return { topics, errors: ["topics.json must be an object with a \"topics\" array"] };
    }
    const seen = new Set();
    json.topics.forEach((t, i) => {
        const where = `topics[${i}]`;
        if (!isPlainObject(t)) { errors.push(`${where}: must be an object`); return; }
        if (!isValidTopicId(t.id)) { errors.push(`${where}: id must match ${TOPIC_ID_RE}`); return; }
        if (seen.has(t.id)) { errors.push(`${where}: duplicate id "${t.id}"`); return; }
        const title = str(t.title);
        if (!title) { errors.push(`${where} (${t.id}): title must be a non-empty string`); return; }
        const page = safePageHref(t.page);
        if (!page) { errors.push(`${where} (${t.id}): page must be a root-level .html file`); return; }
        seen.add(t.id);
        topics.push({ id: t.id, title, page, category: str(t.category) || "Other" });
    });
    return { topics, errors };
}

function safeCall(fn, fallback) {
    try { return fn(); } catch { return fallback; }
}

/** Progress summary for one topic from a progress store (any method may be missing). */
export function topicProgress(store, id) {
    const has = (name) => store && typeof store[name] === "function";
    const best = has("bestScore") ? safeCall(() => store.bestScore(id), null) : null;
    const attempts = has("attempts") ? safeCall(() => store.attempts(id), []) : [];
    return {
        best: best && Number.isFinite(best.percent) ? { percent: best.percent, score: best.score, total: best.total } : null,
        attempts: Array.isArray(attempts) ? attempts.length : 0,
        mastered: has("isMastered") ? safeCall(() => store.isMastered(id, MASTERY_PERCENT) === true, false) : false,
        viewed: has("hasViewedLesson") ? safeCall(() => store.hasViewedLesson(id) === true, false) : false,
    };
}

/**
 * Group topics by category (first-seen order) with availability and progress.
 * @param {{id,title,page,category}[]} topics  from normalizeTopics
 * @param {Record<string, {lesson?: boolean|null, quiz?: boolean|null}>} availability
 * @param {object|null} store  a progress store
 * @returns {{ category: string, topics: object[] }[]}
 */
export function buildTopicIndex(topics, availability = {}, store = null) {
    const groups = new Map();
    for (const t of Array.isArray(topics) ? topics : []) {
        const a = isPlainObject(availability) && isPlainObject(availability[t.id]) ? availability[t.id] : {};
        const norm = (v) => (v === true ? "yes" : v === false ? "no" : "unknown");
        const row = {
            id: t.id,
            title: t.title,
            page: safePageHref(t.page),
            href: topicHref(t.id),
            lesson: norm(a.lesson),
            quiz: norm(a.quiz),
            ...topicProgress(store, t.id),
        };
        if (!groups.has(t.category)) groups.set(t.category, []);
        groups.get(t.category).push(row);
    }
    return [...groups].map(([category, rows]) => ({ category, topics: rows }));
}

/* ------------------------------------------------------------------ */
/* Lesson view model                                                   */
/* ------------------------------------------------------------------ */

/**
 * Turn a parsed lesson (possibly invalid) into plain, well-typed render data.
 * @param {object} lesson
 * @param {string} [fallbackId]  topic id from the URL, used if lesson.id is unusable
 */
export function buildLessonView(lesson, fallbackId = "") {
    const l = isPlainObject(lesson) ? lesson : {};
    const levels = isPlainObject(l.levels) ? l.levels : {};

    const pseudocode = (Array.isArray(l.pseudocode) ? l.pseudocode : [])
        .filter(isPlainObject)
        .map((p) => ({
            name: str(p.name) || "Pseudocode",
            // Lines keep their leading indentation (only trailing space is dropped).
            lines: (Array.isArray(p.lines) ? p.lines : []).filter((x) => typeof x === "string").map((x) => x.replace(/\s+$/, "")),
        }))
        .filter((p) => p.lines.length > 0);

    const complexity = (isPlainObject(l.complexity) ? Object.entries(l.complexity) : [])
        .filter(([, v]) => isPlainObject(v))
        .map(([key, v]) => ({
            key,
            best: str(v.best) || "—",
            average: str(v.average) || "—",
            worst: str(v.worst) || "—",
            space: str(v.space) || "—",
            stable: typeof v.stable === "boolean" ? v.stable : null,
            inPlace: typeof v.inPlace === "boolean" ? v.inPlace : null,
            note: str(v.note),
        }));

    const reviewed = isPlainObject(l.reviewed) && str(l.reviewed.by) && str(l.reviewed.date)
        ? { by: str(l.reviewed.by), date: str(l.reviewed.date) } : null;

    return {
        id: isValidTopicId(l.id) ? l.id : fallbackId,
        title: str(l.title) || "Untitled lesson",
        summary: str(l.summary),
        page: safePageHref(l.page),
        prerequisites: strList(l.prerequisites).filter(isValidTopicId),
        objectives: strList(l.objectives),
        levels: LEVELS.map(({ key, label }) => ({ key, label, paragraphs: strList(levels[key]) })),
        pseudocode,
        complexity,
        showStable: complexity.some((c) => c.stable !== null),
        showInPlace: complexity.some((c) => c.inPlace !== null),
        applications: strList(l.applications),
        misconceptions: (Array.isArray(l.misconceptions) ? l.misconceptions : [])
            .filter(isPlainObject)
            .map((m) => ({ mistake: str(m.mistake), correction: str(m.correction) }))
            .filter((m) => m.mistake && m.correction),
        tryIt: (Array.isArray(l.tryIt) ? l.tryIt : [])
            .filter(isPlainObject)
            .map((t) => ({ label: str(t.label), action: str(t.action), input: str(t.input), expect: str(t.expect) }))
            .filter((t) => t.label && t.action),
        references: strList(l.references),
        reviewed,
    };
}

/** validateLesson() errors as one-line strings for the developer details box. */
export function formatLessonErrors(result) {
    const errors = isPlainObject(result) && Array.isArray(result.errors) ? result.errors : [];
    return errors.map((e) => (isPlainObject(e)
        ? `${e.rule ?? "?"} at ${e.path || "(root)"}: ${e.message ?? ""}`.trim()
        : String(e)));
}

/* ------------------------------------------------------------------ */
/* Quiz view model                                                     */
/* ------------------------------------------------------------------ */

/**
 * Make an invalid bank usable: keep every question that is valid on its own.
 * @returns {{ bank: object|null, errors: string[], dropped: number }}
 *   bank is null when not a single question can be used.
 */
export function salvageBank(bank, topicId) {
    const check = validateBank(bank);
    if (check.ok) return { bank, errors: [], dropped: 0 };
    if (!isPlainObject(bank) || !Array.isArray(bank.questions)) return { bank: null, errors: check.errors, dropped: 0 };

    const id = typeof bank.id === "string" && /^[a-z0-9][a-z0-9-]*$/.test(bank.id) ? bank.id : topicId;
    const title = str(bank.title) || topicId;
    const kept = [];
    const ids = new Set();
    for (const q of bank.questions) {
        if (!isPlainObject(q) || ids.has(q.id)) continue;
        if (validateBank({ id, title, reviewed: null, questions: [q] }).ok) { kept.push(q); ids.add(q.id); }
    }
    const dropped = bank.questions.length - kept.length;
    if (kept.length === 0 || !isValidTopicId(id)) return { bank: null, errors: check.errors, dropped };
    const usable = { id, title, reviewed: null, questions: kept };
    if (str(bank.description)) usable.description = str(bank.description);
    return { bank: usable, errors: check.errors, dropped };
}

/** Question counts per difficulty: { all, easy, medium, hard }. */
export function difficultyCounts(bank) {
    const counts = { all: 0 };
    for (const d of DIFFICULTIES) counts[d] = 0;
    for (const q of isPlainObject(bank) && Array.isArray(bank.questions) ? bank.questions : []) {
        counts.all++;
        if (q && Object.prototype.hasOwnProperty.call(counts, q.difficulty) && q.difficulty !== "all") counts[q.difficulty]++;
    }
    return counts;
}

/** Difficulty <select> options; difficulties with no questions are left out. */
export function difficultyOptions(bank) {
    const counts = difficultyCounts(bank);
    const out = [{ value: "all", label: `All levels (${counts.all})`, count: counts.all }];
    for (const d of DIFFICULTIES) {
        if (counts[d] > 0) out.push({ value: d, label: `${DIFFICULTY_LABELS[d]} (${counts[d]})`, count: counts[d] });
    }
    return out;
}

/** Question-count options for a pool of `available` questions: 5, 10, 15, 20 below it, then all. */
export function countOptions(available) {
    const n = Number.isInteger(available) && available > 0 ? available : 0;
    if (n === 0) return [];
    const out = [5, 10, 15, 20].filter((c) => c < n).map((c) => ({ value: c, label: `${c} questions` }));
    out.push({ value: n, label: n === 1 ? "1 question (all)" : `All ${n} questions` });
    return out;
}

/** Default count: 10 if offered, otherwise all. */
export function defaultCount(available) {
    const opts = countOptions(available);
    return (opts.find((o) => o.value === 10) ?? opts[opts.length - 1] ?? { value: 0 }).value;
}

/**
 * Seed for attempt number `attempt` (1-based). `salt` (e.g. the last attempt's date)
 * keeps the order changing even after the store's attempt history is capped.
 */
export function quizSeed(bankId, attempt, salt = "") {
    return `${bankId}#${attempt}#${salt ?? ""}`;
}

/**
 * How to render the answer control for a prepared question.
 * @returns {{ kind: "radio"|"checkbox"|"text", choices: string[], instructions: string }}
 */
export function answerControl(question) {
    const q = isPlainObject(question) ? question : {};
    if (q.type === "predict") {
        return {
            kind: "text",
            choices: [],
            instructions: q.format === "list"
                ? "Type the values in order, separated by commas or spaces (for example 3, 5)."
                : "Type a short answer. Capital letters and extra spaces do not matter.",
        };
    }
    const choices = Array.isArray(q.choices) ? q.choices.slice() : [];
    if (q.type === "multi") return { kind: "checkbox", choices, instructions: "Select every correct answer." };
    return { kind: "radio", choices, instructions: "Choose one answer." };
}

/**
 * Convert what the student entered into the shape grade() expects.
 * @param {object} question  prepared question
 * @param {{ checked?: number[], text?: string }} input
 * @returns {number | number[] | string | null}  null when nothing was entered
 */
export function readAnswer(question, { checked = [], text = "" } = {}) {
    const kind = answerControl(question).kind;
    const picked = (Array.isArray(checked) ? checked : []).filter((i) => Number.isInteger(i) && i >= 0);
    if (kind === "text") {
        const t = typeof text === "string" ? text.trim() : "";
        return t === "" ? null : t;
    }
    if (kind === "checkbox") return picked.length ? [...new Set(picked)].sort((a, b) => a - b) : null;
    return picked.length ? picked[0] : null;
}

/** Text shown after an answer, right or wrong. */
export function feedbackView(question, result) {
    const correct = Boolean(result && result.correct);
    const expected = result && typeof result.expected === "string" ? result.expected : safeCall(() => correctAnswerText(question), "");
    return {
        correct,
        verdict: correct ? "Correct." : "Not quite.",
        answerLine: question && question.type === "multi"
            ? `Correct answers: ${expected}`
            : `Correct answer: ${expected}`,
        explanation: (result && result.explanation) || (question && question.explanation) || "",
        page: question && typeof question.page === "string" ? question.page : "",
    };
}

/** Short screen-reader announcement for a graded answer. */
export function feedbackAnnouncement(view) {
    return view.correct
        ? `Correct. ${view.explanation}`
        : `Not quite. ${view.answerLine}. ${view.explanation}`;
}

/** Final results text for a finished run. */
export function summaryView(sc, progress) {
    const p = isPlainObject(progress) ? progress : {};
    const lines = {
        score: `${sc.correct} / ${sc.total} correct (${sc.percent}%)`,
        best: p.best ? `Best score: ${p.best.percent}% (${p.best.score} / ${p.best.total})` : "Best score: none yet",
        attempts: `Attempts: ${p.attempts ?? 0}`,
        mastered: Boolean(p.mastered),
        masteryText: p.mastered
            ? "Mastered: your best score is 80% or more."
            : "Not mastered yet. Reach 80% in one attempt to master this topic.",
    };
    return lines;
}

/** Notice text for a progress-store problem, or null when progress is being saved. */
export function progressNotice(problem) {
    switch (problem) {
        case null:
        case undefined:
            return null;
        case "quota":
            return "Progress is not being saved: this browser's storage is full. Your scores still show until you leave this page.";
        case "corrupt":
            return "Saved progress could not be read, so it was started fresh (a backup copy was kept in this browser).";
        case "version":
            return "Saved progress came from a different version of the site, so it was started fresh (a backup copy was kept).";
        default:
            return "Progress is not being saved: this browser is blocking storage (for example in private browsing). Your scores still show until you leave this page.";
    }
}

/**
 * WAI-ARIA tabs keyboard model (automatic activation, wrapping).
 * @returns {number|null} the tab index to select, or null if the key is not a tab key
 */
export function tabKeyTarget(key, index, count) {
    if (!Number.isInteger(count) || count <= 0) return null;
    const i = Number.isInteger(index) && index >= 0 && index < count ? index : 0;
    switch (key) {
        case "ArrowRight": return (i + 1) % count;
        case "ArrowLeft": return (i - 1 + count) % count;
        case "Home": return 0;
        case "End": return count - 1;
        default: return null;
    }
}
