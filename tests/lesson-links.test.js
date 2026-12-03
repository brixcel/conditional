import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { topics } = JSON.parse(readFileSync(new URL("../content/topics.json", import.meta.url), "utf8"));

for (const t of topics) {
  test(`${t.page} has exactly one lesson link for "${t.id}"`, () => {
    const html = readFileSync(new URL(`../${t.page}`, import.meta.url), "utf8");
    const hrefs = [...html.matchAll(/<a\b[^>]*\shref="([^"]*)"/g)].map((m) => m[1]);
    const hits = hrefs.filter((h) => h === `learn.html?topic=${t.id}`);
    assert.equal(hits.length, 1);
    assert.ok(!/<a\b[^>]*\sstyle=/.test(html.split("page-header-actions")[1]?.slice(0, 600) || ""), "no inline style");
  });
}
