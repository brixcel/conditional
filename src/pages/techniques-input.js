/**
 * Pure text-input parsers for the Algorithm Techniques page (C25).
 *
 * DOM-free so they can be unit-tested in Node. Each parser returns
 *   { ok: true, value }            on success
 *   { ok: false, error: string }   with a plain-language reason
 * The algorithm modules validate again; these parsers only turn text into
 * numbers, lists and pairs and reject obviously malformed input early with a
 * message that names the field.
 */

const INT_RE = /^-?\d+$/;

function bad(error) {
    return { ok: false, error };
}

/** Split "1, 2 3;4" into ["1", "2", "3", "4"]. Empty text gives []. */
export function splitTokens(text) {
    if (typeof text !== "string") return [];
    return text.split(/[\s,;]+/).filter(Boolean);
}

/**
 * One whole number within [min, max].
 * @param {string} text
 * @param {{ label: string, min: number, max: number }} opts
 */
export function parseWhole(text, { label, min, max }) {
    const raw = typeof text === "string" ? text.trim() : "";
    if (raw === "") return bad(`${label}: enter a whole number from ${min} to ${max}.`);
    if (!INT_RE.test(raw)) return bad(`${label}: "${raw}" is not a whole number (use ${min} to ${max}).`);
    const value = Number(raw);
    if (value < min || value > max) return bad(`${label} must be from ${min} to ${max} (got ${value}).`);
    return { ok: true, value };
}

/**
 * A list of whole numbers separated by commas, spaces or semicolons.
 * @param {string} text
 * @param {{ label: string, min: number, max: number, maxCount: number, minCount?: number, unique?: boolean }} opts
 */
export function parseIntList(text, { label, min, max, maxCount, minCount = 1, unique = false }) {
    const tokens = splitTokens(text);
    if (tokens.length < minCount) {
        return bad(minCount === 1
            ? `${label}: enter at least one whole number.`
            : `${label}: enter at least ${minCount} whole numbers.`);
    }
    if (tokens.length > maxCount) return bad(`${label}: use at most ${maxCount} numbers (got ${tokens.length}).`);
    const value = [];
    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (!INT_RE.test(t)) return bad(`${label}: "${t}" (entry ${i + 1}) is not a whole number.`);
        const n = Number(t);
        if (n < min || n > max) return bad(`${label}: entry ${i + 1} is ${n}; each number must be from ${min} to ${max}.`);
        value.push(n);
    }
    if (unique) {
        const seen = new Set();
        for (const n of value) {
            if (seen.has(n)) return bad(`${label}: ${n} appears more than once; values must all be different.`);
            seen.add(n);
        }
    }
    return { ok: true, value };
}

/**
 * Half-open intervals written as "start-end" pairs, e.g. "1-4, 3-5 0-6".
 * "[1, 4)" and "1:4" are accepted too. Returns [[start, end], ...].
 * @param {string} text
 * @param {{ maxCount: number, minTime: number, maxTime: number, label?: string }} opts
 */
export function parseIntervals(text, { maxCount, minTime, maxTime, label = "Activities" }) {
    const raw = typeof text === "string" ? text : "";
    // Bracket form "[s, e)" or "(s, e)" becomes "s-e" before splitting on commas.
    const normal = raw
        .replace(/[[(]\s*(\d+)\s*,\s*(\d+)\s*[\])]/g, "$1-$2")
        .replace(/\s*[-–:]\s*/g, "-");
    const tokens = splitTokens(normal);
    if (tokens.length === 0) return bad(`${label}: enter at least one start-end pair, e.g. 1-4.`);
    if (tokens.length > maxCount) return bad(`${label}: use at most ${maxCount} activities (got ${tokens.length}).`);
    const value = [];
    for (let i = 0; i < tokens.length; i++) {
        const m = tokens[i].match(/^(\d+)-(\d+)$/);
        if (!m) return bad(`${label}: "${tokens[i]}" (activity ${i + 1}) is not a start-end pair like 1-4.`);
        const s = Number(m[1]);
        const e = Number(m[2]);
        if (s < minTime || e > maxTime) return bad(`${label}: activity ${i + 1} must use times from ${minTime} to ${maxTime}.`);
        if (s >= e) return bad(`${label}: activity ${i + 1} starts at ${s}, which is not before its end ${e}.`);
        value.push([s, e]);
    }
    return { ok: true, value };
}

/**
 * Lowercase letters a-z only (input is trimmed and lowercased). Empty is allowed.
 * @param {string} text
 * @param {{ label: string, maxLength: number }} opts
 */
export function parseLetters(text, { label, maxLength }) {
    const value = (typeof text === "string" ? text : "").trim().toLowerCase();
    if (value.length > maxLength) return bad(`${label}: use at most ${maxLength} letters (got ${value.length}).`);
    if (!/^[a-z]*$/.test(value)) return bad(`${label}: use only the letters a to z, with no spaces or digits.`);
    return { ok: true, value };
}
