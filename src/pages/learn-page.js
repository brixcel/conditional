/**
 * learn.html controller: topic index, lesson view and quiz runner.
 *
 *   learn.html                 topic index from content/topics.json
 *   learn.html?topic=<id>      content/lessons/<id>.json + content/quizzes/<id>.json
 *
 * New lessons and banks are picked up by file name, with no code change. Every
 * string from content JSON goes into the DOM through textContent / createElement:
 * no innerHTML, no inline styles, no native dialogs. Progress lives in localStorage
 * through src/quiz/progress.js and the page keeps working when storage is blocked.
 */
import { validateLesson } from "../learn/lesson.js";
import { prepareQuiz, grade, score } from "../quiz/quiz.js";
import { createProgressStore, getDefaultStorage, DEFAULT_KEY } from "../quiz/progress.js";
import {
    parseTopicParam, contentPaths, topicHref, safePageHref, availabilityFromStatus,
    normalizeTopics, buildTopicIndex, topicProgress, buildLessonView, formatLessonErrors,
    salvageBank, difficultyOptions, countOptions, defaultCount, quizSeed, answerControl,
    readAnswer, feedbackView, feedbackAnnouncement, summaryView, progressNotice, tabKeyTarget,
    DIFFICULTY_LABELS,
} from "../learn/learn-view.js";

const $ = (id) => document.getElementById(id);
const els = {
    title: $("learnTitle"),
    badge: $("learnBadge"),
    desc: $("learnDesc"),
    back: $("learnBack"),
    storage: $("storageNotice"),
    loadError: $("loadError"),
    loading: $("learnLoading"),
    index: $("indexView"),
    lesson: $("lessonView"),
    lessonBody: $("lessonBody"),
    lessonHeading: $("lessonHeading"),
    lessonPageLink: $("lessonPageLink"),
    quiz: $("quizView"),
    quizBody: $("quizBody"),
};

const store = createProgressStore(getDefaultStorage(), {
    key: DEFAULT_KEY,
    clock: () => new Date().toISOString(),
});

/* ------------------------------------------------------------------ */
/* DOM helpers                                                         */
/* ------------------------------------------------------------------ */

/** createElement with class, text and attributes. Children may be nodes or strings. */
function h(tag, opts = {}, children = []) {
    const node = document.createElement(tag);
    if (opts.cls) node.className = opts.cls;
    if (opts.text !== undefined) node.textContent = opts.text;
    if (opts.attrs) for (const [k, v] of Object.entries(opts.attrs)) if (v !== null && v !== undefined) node.setAttribute(k, String(v));
    for (const c of children) if (c !== null && c !== undefined) node.append(c);
    return node;
}

function announce(message, politeness) {
    if (window.DSA_UI && typeof window.DSA_UI.announce === "function") window.DSA_UI.announce(message, politeness);
}

function showBanner(node, text) {
    node.textContent = text;
    node.hidden = !text;
}

function refreshStorageNotice() {
    showBanner(els.storage, progressNotice(store.problem) || "");
}

/** Called after a write: a failed save keeps the notice up even though problem may be reset later. */
function noteSave(result) {
    if (result && result.saved === false) showBanner(els.storage, progressNotice(store.problem || "unavailable"));
}

function chip(text, tone) {
    return h("span", { cls: `learn-chip learn-chip-${tone}`, text });
}

/* ------------------------------------------------------------------ */
/* Fetching                                                            */
/* ------------------------------------------------------------------ */

async function fetchJson(path) {
    let res;
    try {
        res = await fetch(path, { cache: "no-cache" });
    } catch {
        return { status: "error", message: "the file could not be fetched (network error, or the page was opened from disk without a local server)" };
    }
    if (availabilityFromStatus(res.status) === false) return { status: "missing" };
    if (!res.ok) return { status: "error", message: `the server answered HTTP ${res.status}` };
    try {
        return { status: "ok", data: await res.json() };
    } catch {
        return { status: "error", message: "the file is not valid JSON" };
    }
}

/** true / false / null (unknown). HEAD first; some servers refuse HEAD, so fall back to GET. */
async function fileExists(path) {
    try {
        const res = await fetch(path, { method: "HEAD", cache: "no-cache" });
        const known = availabilityFromStatus(res.status);
        if (known !== null) return known;
        const res2 = await fetch(path, { cache: "no-cache" });
        return availabilityFromStatus(res2.status);
    } catch {
        return null;
    }
}

async function loadTopics() {
    const r = await fetchJson("content/topics.json");
    if (r.status !== "ok") return { topics: [], errors: [`content/topics.json: ${r.status === "missing" ? "file not found" : r.message}`] };
    return normalizeTopics(r.data);
}

/* ------------------------------------------------------------------ */
/* Topic index                                                         */
/* ------------------------------------------------------------------ */

async function showIndex() {
    const { topics, errors } = await loadTopics();
    const availability = {};
    await Promise.all(topics.map(async (t) => {
        const paths = contentPaths(t.id);
        const [lesson, quiz] = await Promise.all([fileExists(paths.lesson), fileExists(paths.quiz)]);
        availability[t.id] = { lesson, quiz };
    }));

    els.loading.hidden = true;
    if (errors.length && topics.length === 0) {
        showBanner(els.loadError, "The topic list could not be loaded. If you opened this file from disk, start a local server (npm run dev) and reload.");
    }

    const groups = buildTopicIndex(topics, availability, store);
    const frag = document.createDocumentFragment();
    for (const group of groups) {
        const headingId = `cat-${group.category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
        const list = h("ul", { cls: "learn-topics" }, group.topics.map(renderTopicRow));
        frag.append(h("section", { cls: "learn-category", attrs: { "aria-labelledby": headingId } }, [
            h("h2", { cls: "learn-category-title", text: group.category, attrs: { id: headingId } }),
            list,
        ]));
    }
    if (errors.length) frag.append(devDetails(`Developer note: ${errors.length} problem(s) in content/topics.json`, errors));
    els.index.replaceChildren(frag);
    els.index.hidden = false;
}

function availabilityChip(label, state) {
    if (state === "yes") return chip(`${label}: ready`, "yes");
    if (state === "no") return chip(`${label}: not yet`, "no");
    return chip(`${label}: unknown`, "no");
}

function renderTopicRow(row) {
    const status = h("p", { cls: "learn-topic-status" }, [
        availabilityChip("Lesson", row.lesson),
        availabilityChip("Quiz", row.quiz),
        row.viewed ? chip("Lesson viewed", "info") : null,
        row.mastered ? chip("Mastered", "mastered") : null,
    ]);
    const progress = h("p", {
        cls: "learn-topic-progress text-muted",
        text: row.best
            ? `Best score ${row.best.percent}% (${row.best.score} / ${row.best.total}), ${row.attempts} attempt${row.attempts === 1 ? "" : "s"}`
            : "No quiz attempts yet",
    });
    const hasContent = row.lesson !== "no" || row.quiz !== "no";
    const actions = h("p", { cls: "learn-topic-actions" }, [
        hasContent && row.href ? h("a", { cls: "btn", text: "Lesson & quiz", attrs: { href: row.href, "aria-label": `Lesson & quiz: ${row.title}` } }) : null,
        row.page ? h("a", { cls: "btn btn-secondary", text: "Visualizer", attrs: { href: row.page, "aria-label": `Visualizer: ${row.title}` } }) : null,
    ]);
    return h("li", { cls: "learn-topic" }, [
        h("h3", { cls: "learn-topic-title", text: row.title }),
        status, progress, actions,
    ]);
}

/* ------------------------------------------------------------------ */
/* Topic view                                                          */
/* ------------------------------------------------------------------ */

async function showTopic(id) {
    const paths = contentPaths(id);
    const [topicsResult, lessonR, quizR] = await Promise.all([loadTopics(), fetchJson(paths.lesson), fetchJson(paths.quiz)]);
    const topic = topicsResult.topics.find((t) => t.id === id) || null;
    els.loading.hidden = true;
    els.back.hidden = false;

    if (!topic && lessonR.status === "missing" && quizR.status === "missing") {
        setHeader(id, "Unknown topic");
        showBanner(els.loadError, `There is no topic called “${id}”. Pick one from the list of all topics.`);
        return;
    }

    const lessonTitle = lessonR.status === "ok" && typeof lessonR.data?.title === "string" ? lessonR.data.title.trim() : "";
    const title = topic?.title || lessonTitle || id;
    setHeader(title, topic?.category || "Lesson & quiz");
    const page = safePageHref(lessonR.data?.page) || topic?.page || null;
    if (page) {
        els.lessonPageLink.href = page;
        els.lessonPageLink.hidden = false;
    }

    renderLessonCard(id, lessonR, topicsResult.topics);
    renderQuizCard(id, quizR);
    refreshStorageNotice();
}

function setHeader(title, badge) {
    els.title.textContent = title;
    els.badge.textContent = badge;
    els.desc.textContent = "Read the lesson, try it on the visualizer, then take the quiz. Scores are kept in this browser only.";
    document.title = `${title} - Lesson & Quiz - DSA Visualizer`;
}

function devDetails(summaryText, lines) {
    return h("details", { cls: "learn-dev-errors" }, [
        h("summary", { text: summaryText }),
        h("ul", {}, lines.map((line) => h("li", { cls: "mono", text: line }))),
    ]);
}

function emptyState(text, page) {
    return h("div", { cls: "learn-empty" }, [
        h("p", { text }),
        page ? h("p", {}, [h("a", { cls: "btn btn-secondary", text: "Open the visualizer", attrs: { href: page } })]) : null,
    ]);
}

/* ---------------- Lesson ---------------- */

function renderLessonCard(id, r, topics) {
    els.lesson.hidden = false;
    if (r.status === "missing") {
        els.lessonBody.replaceChildren(emptyState("No lesson yet for this topic. It is being written; the quiz below (if any) and the visualizer still work."));
        return;
    }
    if (r.status === "error") {
        els.lessonBody.replaceChildren(emptyState(`The lesson could not be loaded: ${r.message}.`));
        return;
    }

    const check = validateLesson(r.data, { fileName: `${id}.json` });
    const view = buildLessonView(r.data, id);
    const knownTopics = new Set(topics.map((t) => t.id));
    const frag = document.createDocumentFragment();

    if (!check.ok) frag.append(devDetails(`Developer note: this lesson has ${check.errors.length} validation problem(s)`, formatLessonErrors(check)));
    if (!view.reviewed) frag.append(h("p", { cls: "learn-draft text-muted", text: "Draft: this lesson has not been reviewed yet. Report anything that does not match the visualizer." }));

    if (view.summary) frag.append(h("p", { cls: "learn-summary", text: view.summary }));

    if (view.prerequisites.length) {
        const items = [];
        view.prerequisites.forEach((p, i) => {
            if (i > 0) items.push(", ");
            items.push(knownTopics.has(p) ? h("a", { text: p, attrs: { href: topicHref(p) } }) : p);
        });
        frag.append(h("p", { cls: "learn-prereq text-secondary" }, ["Before this: ", ...items]));
    }

    if (view.objectives.length) frag.append(section("What you will be able to do", h("ul", { cls: "learn-list" }, view.objectives.map((o) => h("li", { text: o })))));
    frag.append(section("Explanation by level", levelTabs(view)));

    if (view.pseudocode.length) {
        frag.append(section("Pseudocode", ...view.pseudocode.map((p) => h("div", { cls: "learn-code" }, [
            h("h4", { cls: "learn-subtitle", text: p.name }),
            h("ol", { cls: "pseudocode", attrs: { "aria-label": `${p.name} pseudocode` } }, p.lines.map((line) => h("li", { text: line }))),
        ]))));
    }

    if (view.complexity.length) frag.append(section("Complexity", complexityTable(view)));
    if (view.applications.length) frag.append(section("Where it is used", h("ul", { cls: "learn-list" }, view.applications.map((a) => h("li", { text: a })))));

    if (view.misconceptions.length) {
        frag.append(section("Common misconceptions", h("ul", { cls: "learn-misconceptions" }, view.misconceptions.map((m) => h("li", { cls: "learn-misconception" }, [
            h("p", {}, [h("strong", { text: "Mistake: " }), m.mistake]),
            h("p", {}, [h("strong", { text: "Actually: " }), m.correction]),
        ])))));
    }

    if (view.tryIt.length) {
        const list = h("ol", { cls: "learn-tryit" }, view.tryIt.map((t) => h("li", {}, [
            h("p", { cls: "learn-tryit-label" }, [h("strong", { text: t.label })]),
            h("p", { text: t.action }),
            t.input ? h("p", {}, ["Type: ", h("code", { cls: "learn-input mono", text: t.input })]) : null,
            t.expect ? h("p", { cls: "text-secondary" }, [h("strong", { text: "You should see: " }), t.expect]) : null,
        ])));
        const link = view.page ? h("p", {}, [h("a", { cls: "btn", text: "Open the visualizer", attrs: { href: view.page } })]) : null;
        frag.append(section("Try it on the visualizer", list, link));
    }

    if (view.references.length) frag.append(section("References", h("ul", { cls: "learn-list learn-refs" }, view.references.map((ref) => h("li", { text: ref })))));

    els.lessonBody.replaceChildren(frag);
    noteSave(store.markLessonViewed(id));
}

function section(title, ...children) {
    return h("div", { cls: "learn-section" }, [h("h3", { cls: "learn-section-title", text: title }), ...children]);
}

function complexityTable(view) {
    const headers = ["Operation", "Best", "Average", "Worst", "Extra space"];
    if (view.showStable) headers.push("Stable");
    if (view.showInPlace) headers.push("In place");
    const yesNo = (v) => (v === true ? "Yes" : v === false ? "No" : "—");
    const rows = view.complexity.map((c) => {
        const cells = [h("th", { text: c.key, attrs: { scope: "row" } }),
            h("td", { text: c.best }), h("td", { text: c.average }), h("td", { text: c.worst }), h("td", { text: c.space })];
        if (view.showStable) cells.push(h("td", { text: yesNo(c.stable) }));
        if (view.showInPlace) cells.push(h("td", { text: yesNo(c.inPlace) }));
        return h("tr", {}, cells);
    });
    const table = h("table", { cls: "cx-table" }, [
        h("caption", { cls: "visually-hidden", text: "Time and extra space complexity" }),
        h("thead", {}, [h("tr", {}, headers.map((t) => h("th", { text: t, attrs: { scope: "col" } })))]),
        h("tbody", {}, rows),
    ]);
    const notes = view.complexity.filter((c) => c.note);
    return h("div", {}, [
        h("div", { cls: "table-wrap", attrs: { role: "region", "aria-label": "Complexity table (scrolls sideways)", tabindex: "0" } }, [table]),
        notes.length ? h("ul", { cls: "learn-list learn-notes" }, notes.map((c) => h("li", {}, [h("strong", { cls: "mono", text: `${c.key}: ` }), c.note]))) : null,
    ]);
}

let tabsCounter = 0;
function levelTabs(view) {
    const base = `lvl${++tabsCounter}`;
    const tabs = [];
    const panels = [];
    view.levels.forEach((lvl, i) => {
        const tabId = `${base}-tab-${lvl.key}`;
        const panelId = `${base}-panel-${lvl.key}`;
        tabs.push(h("button", {
            cls: "learn-tab",
            text: lvl.label,
            attrs: { type: "button", role: "tab", id: tabId, "aria-controls": panelId, "aria-selected": i === 0 ? "true" : "false", tabindex: i === 0 ? "0" : "-1" },
        }));
        const paras = lvl.paragraphs.length
            ? lvl.paragraphs.map((p) => h("p", { text: p }))
            : [h("p", { cls: "text-muted", text: "No text for this level yet." })];
        const panel = h("div", { cls: "learn-tabpanel", attrs: { role: "tabpanel", id: panelId, "aria-labelledby": tabId, tabindex: "0" } }, paras);
        panel.hidden = i !== 0;
        panels.push(panel);
    });

    const select = (index, focus) => {
        tabs.forEach((t, i) => {
            const on = i === index;
            t.setAttribute("aria-selected", on ? "true" : "false");
            t.setAttribute("tabindex", on ? "0" : "-1");
            panels[i].hidden = !on;
        });
        if (focus) tabs[index].focus();
    };
    const list = h("div", { cls: "learn-tabs", attrs: { role: "tablist", "aria-label": "Explanation level" } }, tabs);
    tabs.forEach((t, i) => t.addEventListener("click", () => select(i, false)));
    list.addEventListener("keydown", (e) => {
        const current = tabs.indexOf(document.activeElement);
        if (current === -1) return;
        const next = tabKeyTarget(e.key, current, tabs.length);
        if (next === null) return;
        e.preventDefault();
        select(next, true);
    });
    return h("div", { cls: "learn-levels" }, [list, ...panels]);
}

/* ---------------- Quiz ---------------- */

const quizState = {
    bank: null,
    difficulty: "all",
    count: 0,
    run: null, // { quiz, index, results: [], hintsUsed, hinted: Set }
    sessionRuns: 0,
};

function renderQuizCard(id, r) {
    els.quiz.hidden = false;
    if (r.status === "missing") {
        els.quizBody.replaceChildren(emptyState("No quiz yet for this topic. Check back later."));
        return;
    }
    if (r.status === "error") {
        els.quizBody.replaceChildren(emptyState(`The quiz could not be loaded: ${r.message}.`));
        return;
    }
    const salvage = salvageBank(r.data, id);
    quizState.bank = salvage.bank;
    quizState.devNote = salvage.errors.length
        ? devDetails(`Developer note: this quiz bank has ${salvage.errors.length} validation problem(s); ${salvage.dropped} question(s) were left out`, salvage.errors)
        : null;
    if (!salvage.bank) {
        els.quizBody.replaceChildren(...[emptyState("This quiz has no usable questions yet."), quizState.devNote].filter(Boolean));
        return;
    }
    quizState.difficulty = "all";
    quizState.count = defaultCount(salvage.bank.questions.length);
    renderSetup();
}

function poolSize(difficulty) {
    return difficultyOptions(quizState.bank).find((o) => o.value === difficulty)?.count ?? 0;
}

function progressLine(bankId) {
    const p = topicProgress(store, bankId);
    const text = p.best
        ? `Best score: ${p.best.percent}% (${p.best.score} / ${p.best.total}). Attempts: ${p.attempts}.`
        : "You have not taken this quiz yet.";
    return h("p", { cls: "quiz-progress-line text-secondary" }, [text, p.mastered ? " " : null, p.mastered ? chip("Mastered", "mastered") : null]);
}

function fillSelect(select, options, value) {
    select.replaceChildren(...options.map((o) => {
        const opt = h("option", { text: o.label, attrs: { value: o.value } });
        opt.selected = String(o.value) === String(value);
        return opt;
    }));
}

function renderSetup(focusStart = false) {
    const bank = quizState.bank;
    const difficulty = h("select", { attrs: { id: "quizDifficulty" } });
    fillSelect(difficulty, difficultyOptions(bank), quizState.difficulty);
    const count = h("select", { attrs: { id: "quizCount" } });
    const syncCount = () => {
        const n = poolSize(quizState.difficulty);
        const opts = countOptions(n);
        if (!opts.some((o) => o.value === quizState.count)) quizState.count = defaultCount(n);
        fillSelect(count, opts, quizState.count);
    };
    syncCount();
    difficulty.addEventListener("change", () => { quizState.difficulty = difficulty.value; syncCount(); });
    count.addEventListener("change", () => { quizState.count = Number(count.value); });

    const start = h("button", { cls: "btn", text: "Start quiz", attrs: { type: "submit" } });
    const form = h("form", { cls: "quiz-setup", attrs: { novalidate: "" } }, [
        h("div", { cls: "controls-row" }, [
            h("label", { cls: "field" }, [h("span", { cls: "field-label", text: "Difficulty" }), difficulty]),
            h("label", { cls: "field" }, [h("span", { cls: "field-label", text: "Questions" }), count]),
        ]),
        h("div", { cls: "controls-row" }, [start]),
    ]);
    form.addEventListener("submit", (e) => {
        e.preventDefault();
        quizState.difficulty = difficulty.value;
        quizState.count = Number(count.value);
        startRun();
    });

    els.quizBody.replaceChildren(...[
        bank.description ? h("p", { cls: "concept-body", text: bank.description }) : null,
        h("p", { cls: "text-secondary", text: `${bank.questions.length} question${bank.questions.length === 1 ? "" : "s"} in this quiz. You see the explanation after every answer. Hints are free.` }),
        progressLine(bank.id),
        form,
        quizState.devNote,
    ].filter(Boolean));
    if (focusStart) start.focus();
}

function startRun() {
    const bank = quizState.bank;
    const past = store.attempts(bank.id);
    const last = past.length ? past[past.length - 1] : null;
    quizState.sessionRuns++;
    const attemptNo = past.length + quizState.sessionRuns;
    let quiz;
    try {
        quiz = prepareQuiz(bank, {
            seed: quizSeed(bank.id, attemptNo, last?.date ?? ""),
            count: quizState.count,
            difficulty: quizState.difficulty,
        });
    } catch (e) {
        els.quizBody.replaceChildren(emptyState(`The quiz could not start: ${e.message}`));
        return;
    }
    if (quiz.questions.length === 0) {
        els.quizBody.replaceChildren(emptyState("No questions match that difficulty."));
        return;
    }
    quizState.run = { quiz, index: 0, results: [], hintsUsed: 0, hinted: new Set() };
    renderQuestion();
}

function renderQuestion() {
    const run = quizState.run;
    const q = run.quiz.questions[run.index];
    const control = answerControl(q);
    const n = run.quiz.questions.length;
    const qid = `q${run.index}`;
    const instrId = `${qid}-instr`;
    const errId = `${qid}-err`;

    const header = h("p", { cls: "quiz-counter" }, [
        h("span", { cls: "mono", text: `Question ${run.index + 1} of ${n}` }),
        " ",
        chip(DIFFICULTY_LABELS[q.difficulty] || q.difficulty, "info"),
    ]);

    const fieldset = h("fieldset", { cls: "quiz-fieldset", attrs: { "aria-describedby": instrId } });
    fieldset.append(h("legend", { cls: "quiz-prompt", text: q.prompt }));
    fieldset.append(h("p", { cls: "quiz-instructions text-muted", text: control.instructions, attrs: { id: instrId } }));

    let textInput = null;
    const choiceLabels = [];
    if (control.kind === "text") {
        textInput = h("input", { attrs: { type: "text", id: `${qid}-text`, autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-describedby": `${instrId} ${errId}` } });
        fieldset.append(h("label", { cls: "field quiz-text" }, [h("span", { cls: "field-label", text: "Your answer" }), textInput]));
    } else {
        const group = h("div", { cls: "quiz-choices" });
        control.choices.forEach((choice, i) => {
            const input = h("input", { attrs: { type: control.kind, name: qid, value: i } });
            const mark = h("span", { cls: "quiz-choice-mark" });
            const label = h("label", { cls: "quiz-choice" }, [input, h("span", { cls: "quiz-choice-text", text: choice }), mark]);
            choiceLabels.push({ label, input, mark });
            group.append(label);
        });
        fieldset.append(group);
    }

    const err = h("p", { cls: "quiz-error", attrs: { id: errId } });
    const check = h("button", { cls: "btn", text: "Check answer", attrs: { type: "submit" } });
    const actions = h("div", { cls: "controls-row" }, [check]);

    let hintBlock = null;
    if (q.hint) {
        const hintId = `${qid}-hint`;
        const hintText = h("p", { cls: "quiz-hint", text: `Hint: ${q.hint}`, attrs: { id: hintId } });
        hintText.hidden = true;
        const hintBtn = h("button", { cls: "btn btn-secondary", text: "Show hint", attrs: { type: "button", "aria-expanded": "false", "aria-controls": hintId } });
        hintBtn.addEventListener("click", () => {
            const open = hintText.hidden;
            hintText.hidden = !open;
            hintBtn.setAttribute("aria-expanded", open ? "true" : "false");
            hintBtn.textContent = open ? "Hide hint" : "Show hint";
            if (open && !run.hinted.has(q.id)) { run.hinted.add(q.id); run.hintsUsed++; }
        });
        actions.append(hintBtn);
        hintBlock = hintText;
    }

    const feedback = h("div", { cls: "quiz-feedback", attrs: { tabindex: "-1" } });
    feedback.hidden = true;

    const form = h("form", { cls: "quiz-question", attrs: { novalidate: "" } }, [fieldset, err, actions, hintBlock, feedback].filter(Boolean));
    form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (run.results.length > run.index) return; // already graded
        const checked = choiceLabels.filter((c) => c.input.checked).map((c) => Number(c.input.value));
        const answer = readAnswer(q, { checked, text: textInput ? textInput.value : "" });
        if (answer === null) {
            err.textContent = control.kind === "text" ? "Type an answer first." : "Choose an answer first.";
            announce(err.textContent, "assertive");
            (textInput || choiceLabels[0]?.input)?.focus();
            return;
        }
        err.textContent = "";
        const result = grade(q, answer);
        run.results.push({ id: q.id, prompt: q.prompt, correct: result.correct, expected: result.expected });
        showFeedback({ q, result, fieldset, check, feedback, choiceLabels, answer });
    });

    els.quizBody.replaceChildren(header, form);
    (textInput || choiceLabels[0]?.input)?.focus();
}

function showFeedback({ q, result, fieldset, check, feedback, choiceLabels, answer }) {
    const run = quizState.run;
    const view = feedbackView(q, result);
    fieldset.disabled = true;
    check.hidden = true;

    // Mark choices with text, not colour alone.
    const correctSet = new Set(q.type === "multi" ? q.answerIndices : [q.answerIndex]);
    const picked = new Set(Array.isArray(answer) ? answer : [answer]);
    choiceLabels.forEach(({ label, mark }, i) => {
        if (correctSet.has(i)) { label.classList.add("is-correct"); mark.textContent = picked.has(i) ? "Correct answer, your choice" : "Correct answer"; }
        else if (picked.has(i)) { label.classList.add("is-wrong"); mark.textContent = "Your choice"; }
    });

    feedback.classList.add(view.correct ? "is-correct" : "is-wrong");
    const last = run.index === run.quiz.questions.length - 1;
    const next = h("button", { cls: "btn", text: last ? "See results" : "Next question", attrs: { type: "button" } });
    next.addEventListener("click", () => {
        if (last) finishRun();
        else { run.index++; renderQuestion(); }
    });
    feedback.replaceChildren(...[
        h("p", { cls: "quiz-verdict" }, [h("span", { cls: "quiz-verdict-icon", text: view.correct ? "✓" : "✗", attrs: { "aria-hidden": "true" } }), view.verdict]),
        view.correct ? null : h("p", { cls: "quiz-answer" }, [h("strong", { text: view.answerLine })]),
        h("p", { cls: "quiz-explanation", text: view.explanation }),
        view.page ? h("p", { cls: "text-muted", text: `See it: ${view.page}` }) : null,
        h("div", { cls: "controls-row" }, [next]),
    ].filter(Boolean));
    feedback.hidden = false;
    announce(feedbackAnnouncement(view), "polite");
    next.focus();
}

function finishRun() {
    const run = quizState.run;
    const bank = quizState.bank;
    const sc = score(run.results);
    noteSave(store.recordAttempt(bank.id, { score: sc.correct, total: sc.total, hintsUsed: run.hintsUsed }));
    const lines = summaryView(sc, topicProgress(store, bank.id));

    const heading = h("h3", { cls: "learn-section-title", text: "Results", attrs: { tabindex: "-1" } });
    const retry = h("button", { cls: "btn", text: "Retry (new order)", attrs: { type: "button" } });
    retry.addEventListener("click", startRun);
    const change = h("button", { cls: "btn btn-secondary", text: "Change settings", attrs: { type: "button" } });
    change.addEventListener("click", () => { quizState.run = null; renderSetup(true); });

    const review = h("ol", { cls: "quiz-review" }, run.results.map((r) => h("li", { cls: r.correct ? "is-correct" : "is-wrong" }, [
        h("strong", { text: r.correct ? "✓ Correct: " : "✗ Incorrect: " }),
        r.prompt,
        r.correct ? null : h("span", { cls: "quiz-review-answer text-secondary", text: ` Answer: ${r.expected}` }),
    ])));

    els.quizBody.replaceChildren(...[
        heading,
        h("p", { cls: "quiz-score", text: lines.score }),
        h("p", { cls: "text-secondary", text: `${lines.best}. ${lines.attempts}.` }),
        h("p", {}, [lines.mastered ? chip("Mastered", "mastered") : null, lines.mastered ? " " : null, lines.masteryText]),
        run.hintsUsed ? h("p", { cls: "text-muted", text: `Hints used: ${run.hintsUsed}. Hints never lower your score.` }) : null,
        h("div", { cls: "controls-row" }, [retry, change]),
        h("h4", { cls: "learn-subtitle", text: "Review" }),
        review,
    ].filter(Boolean));
    announce(`Quiz finished. ${lines.score}. ${lines.best}.`, "polite");
    heading.focus();
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

async function main() {
    refreshStorageNotice();
    const route = parseTopicParam(window.location.search);
    try {
        if (route.kind === "index") await showIndex();
        else if (route.kind === "topic") await showTopic(route.id);
        else {
            els.loading.hidden = true;
            els.back.hidden = false;
            setHeader("Topic not found", "Lessons & Quizzes");
            showBanner(els.loadError, `“${route.raw}” is not a valid topic link. Topic names use only lower-case letters, digits and hyphens. Pick a topic from the list.`);
        }
    } catch (e) {
        els.loading.hidden = true;
        showBanner(els.loadError, `Something went wrong while loading this page: ${e && e.message ? e.message : e}`);
    }
}

main();
