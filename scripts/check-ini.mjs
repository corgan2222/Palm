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
const { keyCode, keyText } = await import("../src/keyname.ts");
const f7 = { code: "F7", keyCode: 0x76, ctrlKey: false, shiftKey: false, altKey: false };
assert.equal(keyText(f7, "F6"), "F7");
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
console.log("check-ini: all fine");
