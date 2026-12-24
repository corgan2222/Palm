// Checks the Mods of the week: same for everyone, changes on Monday, and only mods that are fit for it.
// Run with: node scripts/check-week.mjs
import assert from "node:assert/strict";
import { modsOfWeek, weekOf } from "../src/week.ts";

const day = (s) => weekOf(Date.parse(s));
assert.equal(day("2026-12-21T00:00:00Z"), day("2026-12-27T23:59:59Z"));
assert.equal(day("2026-12-28T00:00:00Z"), day("2026-12-27T23:59:59Z") + 1);

const mod = (n, more) => ({ uid: `github:a/${n}`, source: "portwatch", category: "fun", image: "x", summary: "x", stars: n, likes: 0, runners: [{ status: "yes", kind: "works" }], ...more });
const all = Array.from({ length: 60 }, (_, n) => mod(n));
const pick = (w, list = all) => modsOfWeek(list, w).map((m) => m.uid);
assert.deepEqual(pick(5), pick(5, [...all].reverse()), "the list's order does not matter");
const round = [10, 11, 12, 13, 14].flatMap((w) => pick(w));
assert.equal(new Set(round).size, 25, "five a week, and none comes twice in a round");
assert.ok(round.every((u) => Number(u.split("/")[1]) >= 35), "only the best-liked take part");
assert.deepEqual([0, 1, 3, 7].map((n) => pick(8, all.slice(0, n)).length), [0, 1, 3, 5], "short lists work too");
for (const bad of [{ image: null }, { summary: "" }, { archived: true }, { beside: true }, { source: "link" }, { category: "hooks" }, { runners: [{ status: "unknown", kind: "none" }] }, { runners: [{ status: "yes", kind: "works" }, { status: "no", kind: "broken" }] }])
  assert.deepEqual(pick(1, [mod(1, bad)]), [], JSON.stringify(bad));
console.log("check-week: all fine");
