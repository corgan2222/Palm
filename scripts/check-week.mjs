// Checks the Mod of the week: same for everyone, changes on Monday, and only mods that are fit for it.
// Run with: node scripts/check-week.mjs
import assert from "node:assert/strict";
import { modOfWeek, weekOf } from "../src/week.ts";

const day = (s) => weekOf(Date.parse(s));
assert.equal(day("2026-12-21T00:00:00Z"), day("2026-12-27T23:59:59Z"));
assert.equal(day("2026-12-28T00:00:00Z"), day("2026-12-27T23:59:59Z") + 1);

const mod = (n, more) => ({ uid: `github:a/${n}`, source: "portwatch", category: "fun", image: "x", summary: "x", stars: n, likes: 0, runners: [{ status: "yes", kind: "works" }], ...more });
const all = Array.from({ length: 60 }, (_, n) => mod(n));
const pick = (w, list = all) => modOfWeek(list, w)?.uid;
assert.equal(pick(5), pick(5, [...all].reverse()), "the list's order does not matter");
const year = Array.from({ length: 52 }, (_, w) => pick(w));
assert.equal(new Set(year.slice(20, 40)).size, 20, "no mod comes twice in a round");
assert.ok(pick(7, all.slice(0, 1)) && pick(7, []) === undefined, "short lists work too");
assert.ok(year.every((u) => Number(u.split("/")[1]) >= 35), "only the best-liked take part");
for (const bad of [{ image: null }, { summary: "" }, { archived: true }, { beside: true }, { source: "link" }, { category: "hooks" }, { runners: [{ status: "unknown", kind: "none" }] }, { runners: [{ status: "yes", kind: "works" }, { status: "no", kind: "broken" }] }])
  assert.equal(pick(1, [mod(1, bad)]), undefined, JSON.stringify(bad));
console.log("check-week: all fine");
