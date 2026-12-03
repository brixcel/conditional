// C30 static checks: error linkage on the linear / linked-list pages, the searching
// bar fade, and the control border token. Plain text parsing, no browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const CSS = read("main.css").replace(/\r\n/g, "\n");
const PAGES_DIR = join(ROOT, "src", "pages");
const controllers = readdirSync(PAGES_DIR).filter((f) => f.endsWith("-page.js")).sort();

/** Body of the first rule whose selector list is exactly `selector`. */
function rule(selector) {
    const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, (ch) => `\\${ch}`);
    const m = CSS.match(new RegExp(String.raw`(?:^|\n)${esc}\s*\{([^}]*)\}`));
    assert.ok(m, `rule not found: ${selector}`);
    return m[1];
}

test("found page controllers", () => {
    assert.ok(controllers.length >= 20);
});

for (const file of controllers) {
    const src = read(`src/pages/${file}`);
    // A controller that validates user input shows errors, so it must link them to the field.
    if (!/from\s+["'][^"']*validate\.js["']/.test(src)) continue;
    test(`${file}: input errors set aria-invalid via markInvalid or directly`, () => {
        assert.ok(/markInvalid\?\.\(|aria-invalid/.test(src), "validates input but never marks the field invalid");
    });
}

test("the seven linear and linked-list controllers use DSA_UI.markInvalid", () => {
    for (const name of ["stack", "regular-queue", "circular-queue", "priority-queue",
        "singly-linked-list", "doubly-linked-list", "circular-linked-list"]) {
        const src = read(`src/pages/${name}-page.js`);
        assert.match(src, /DSA_UI\?\.markInvalid\?\.\(/, `${name} does not call markInvalid`);
    }
});

test("shared.js exposes markInvalid and still exposes announce", () => {
    const js = read("shared.js");
    assert.match(js, /markInvalid:\s*markInvalid/);
    assert.match(js, /announce:\s*announce/);
    assert.match(js, /aria-invalid/);
    assert.match(js, /aria-describedby/);
});

test(".bar.is-outside no longer sets opacity on the bar", () => {
    assert.doesNotMatch(CSS, /\.bar\.is-outside\s*\{[^}]*opacity/);
    const faded = CSS.match(/\.bar\.is-outside\s+\.bar-fill\s*\{([^}]*)\}/);
    assert.ok(faded, "expected a .bar.is-outside .bar-fill rule");
    assert.doesNotMatch(faded[1], /opacity/);
});

test("--control-border is defined in light and both dark blocks", () => {
    assert.equal((CSS.match(/--control-border:\s*#[0-9A-Fa-f]{6}/g) || []).length, 3);
});

test("text inputs, selects, secondary buttons and the Modules button use --control-border", () => {
    assert.match(rule('input[type="text"], input[type="number"], input[type="search"], select'), /border:\s*[\d.]+px solid var\(--control-border\)/);
    assert.match(rule("input:disabled, select:disabled"), /border-color:\s*var\(--control-border\)/);
    assert.match(rule(".btn-secondary"), /border:\s*1px solid var\(--control-border\)/);
    assert.match(rule(".nav-open-btn"), /border:\s*1px solid var\(--control-border\)/);
});

test("--control-border reaches 3:1 on the card in both themes", () => {
    const lum = (hex) => {
        const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
            .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const values = [...CSS.matchAll(/--control-border:\s*(#[0-9A-Fa-f]{6})/g)].map((m) => m[1]);
    assert.ok(ratio(values[0], "#FFFFFF") >= 3, "light");
    assert.ok(ratio(values[1], "#111827") >= 3, "dark");
});

test("Modules button and progress slider have a 44px target", () => {
    assert.match(rule(".nav-open-btn"), /min-height:\s*var\(--touch-min\)/);
    assert.doesNotMatch(CSS, /\.nav-open-btn\s*\{[^}]*min-height:\s*36px/);
    assert.match(rule(".player-progress"), /height:\s*var\(--touch-min\)/);
});
