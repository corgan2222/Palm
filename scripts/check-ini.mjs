// Checks the settings-file form: values are found, and changing one leaves every other byte alone.
// Run with: node scripts/check-ini.mjs   (Node 22.6 or newer reads the TypeScript file directly)
import assert from "node:assert/strict";
import { fields, flip, setValue } from "../src/ini.ts";

const text = [
  "; quicksave",
  "[keys]",
  "; the key that saves",
  "key = F6   ; default",
  "slots=1, 2, 3",
  "",
  "[menu]",
  "# start with the menu open",
  "Autosave = False",
  "this line is not an option",
  "path = C:\\Games\\x",
].join("\n");

const all = fields(text);
assert.deepEqual(all.map((f) => [f.section, f.name, f.value]), [
  ["keys", "key", "F6"],
  ["keys", "slots", "1, 2, 3"],
  ["menu", "Autosave", "False"],
  ["menu", "path", "C:\\Games\\x"],
]);
assert.equal(all[0].hint, "the key that saves");
assert.equal(all[2].hint, "start with the menu open");

// One value changes; spacing, the comment after it and every other line stay.
const next = setValue(text, all[0], "F9");
assert.equal(next.split("\n")[3], "key = F9   ; default");
assert.deepEqual(next.split("\n").filter((_, i) => i !== 3), text.split("\n").filter((_, i) => i !== 3));

// A switch keeps the spelling the file uses.
assert.equal(flip("False", true), "True");
assert.equal(flip("ON", false), "OFF");
assert.equal(flip("yes", false), "no");
assert.equal(setValue(text, all[2], flip(all[2].value, true)).split("\n")[8], "Autosave = True");

// A pressed key is written the way the file already writes its keys.
const { codeName, keyCode, keyText } = await import("../src/keyname.ts");
const f7 = { code: "F7", keyCode: 0x76, ctrlKey: false, shiftKey: false, altKey: false };
assert.equal(keyText(f7, "F6"), "F7");
assert.deepEqual(["119", "0x75", "Ctrl+0x2D", "\"135\"", "75", "F8", "8", "K"].map(codeName), ["F8", "F6", "Ctrl+Insert", "F24", "K", null, null, null]);
assert.equal(keyText(f7, "0x75"), "0x76");
assert.equal(keyText(f7, "VK_F6"), "VK_F7");
assert.equal(keyText({ ...f7, code: "Insert", keyCode: 45 }, "HOME"), "INSERT");
assert.equal(keyText({ ...f7, code: "KeyK", keyCode: 75 }, "J"), "K");
assert.equal(keyText({ ...f7, code: "Numpad5", keyCode: 101 }, "NUMPAD8"), "NUMPAD5");
assert.equal(keyText({ ...f7, code: "F11", keyCode: 0x7a, altKey: true }, "F11"), "Alt+F11", "a held modifier is part of the choice");
assert.equal(keyText({ ...f7, code: "Insert", keyCode: 45, ctrlKey: true }, "HOME"), "CTRL+INSERT");
assert.equal(keyText({ ...f7, ctrlKey: true, shiftKey: true }, "Ctrl+F6"), "Ctrl+Shift+F7");
assert.equal(keyText({ ...f7, code: "ShiftLeft", keyCode: 16 }, "F6"), null);

// The key that shows the list in the game, with what is held.
assert.equal(keyCode(f7), 0x76);
assert.equal(keyCode({ ...f7, code: "Minus", keyCode: 0xdb, shiftKey: true }), 0x2db, "? on a German keyboard");
assert.equal(keyCode({ ...f7, ctrlKey: true, altKey: true }), 0x576);
assert.equal(keyCode({ ...f7, code: "ShiftLeft", keyCode: 16, shiftKey: true }), null);

// The keyboard: no two keys on one place, whatever its form, and a stated key is found on it once.
const { isOn, parts, spots, shape } = await import("../src/keyboard.ts");
const signs = (more) => [[0x15, "Z", "z", "Z"], [0x2b, "#", "#", "'"], [0x0c, "ß", "ß", "?"], [0x35, "-", "-", "_"], ...more].map(([scan, name, base, shift]) => ({ scan, vk: 0, name, base, shift }));
const german = signs([[0x56, "<", "<", ">"]]);
const us = signs([[0x56, "#", "#", "|"]]);
const brazil = signs([[0x56, "\\", "\\", "|"], [0x73, "/", "/", "?"]]);
assert.deepEqual([german, us, brazil].map((c) => Object.values(shape(c)).join()), ["true,false,false", "false,false,false", "true,true,false"]);
for (const caps of [german, us, brazil, signs([[0x7d, "¥", "¥", "|"]])]) {
  const { keys, width, height } = spots(caps, true);
  for (const [i, a] of keys.entries()) {
    assert.ok(a.x >= 0 && a.x + a.w <= width + 1e-9 && a.y + a.h <= height + 1e-9, JSON.stringify(a));
    for (const b of keys.slice(i + 1)) assert.ok(a.x + a.w <= b.x + 1e-9 || b.x + b.w <= a.x + 1e-9 || a.y + a.h <= b.y + 1e-9 || b.y + b.h <= a.y + 1e-9, `${JSON.stringify(a)} lies on ${JSON.stringify(b)}`);
  }
}
for (const key of ["Z", "?", "F1", "Num 5", "Shift", "Caps Lock"]) assert.equal(spots(german, true).keys.filter((k) => isOn(k, german, key)).length, 1, key);
assert.deepEqual([parts("Ctrl+Shift+F1"), parts("?"), parts("+"), parts("Alt++"), parts("Num +")].map((p) => `${p.held}|${p.key}`), ["Ctrl+Shift|F1", "|?", "|+", "Alt|+", "|Num +"]);
// The Stream Deck: buttons keep their place, and more keys than buttons make pages.
const { arrange, put, said, swap } = await import("../src/deck.ts");
const { deckPage } = await import("../src-tauri/streamdeck/pages.js");
assert.deepEqual(arrange(["a", null, "gone"], ["x"], ["a", "b", "x", "c"]), ["a", "b", "gone", "c"]);
assert.deepEqual(put(["a", "b"], [], 0, "b"), { slots: ["b", "a"], removed: [] });
assert.deepEqual(put(["a", "b"], [], 1, null), { slots: ["a"], removed: ["b"] });
assert.deepEqual(put(["a"], ["b"], 0, "b"), { slots: ["b"], removed: ["a"] });
assert.equal(said("SettingsKey", false), "Settings");
assert.deepEqual([said("menu_key"), said("overlay_toggle_key"), said("FastTravelKey")], ["", "overlay toggle", "Fast Travel"]);
assert.deepEqual([swap(["a", "b"], 0, 3), swap(["a", null, "b"], 1, 2)], [[null, "b", null, "a"], ["a", "b"]]);
assert.deepEqual(deckPage(["a"], 6, 3, 1, 2), { page: 1, pages: 2, at: [5, 6, 7, "back", 8, 9] });
assert.deepEqual(deckPage(["a", "b", null], 2, 2, 0), { page: 0, pages: 1, at: [0, 1] });
for (const [cols, rows] of [[5, 3], [3, 2], [8, 4], [4, 2]])
  for (let n = 1; n < 100; n++) {
    const keys = Array.from({ length: n }, (_, i) => String(i));
    const { pages } = deckPage(keys, cols * rows, cols, 0);
    const all = Array.from({ length: pages }, (_, p) => deckPage(keys, cols * rows, cols, p).at);
    // Every key is on exactly one page, every page but the last leads on, and every one but the first leads back.
    assert.deepEqual(all.flat().filter((a) => a < n), keys.map(Number));
    assert.ok(all.every((at, p) => at.length === cols * rows && at.includes("more") === p < pages - 1 && at.includes("back") === p > 0 && at.some((a) => a < n)));
  }
console.log("check-ini: all fine");
