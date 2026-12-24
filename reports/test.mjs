// The report inbox and the command that reads it, together. Run with `npm run test:reports`.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { d1, serve } from "./local.mjs";

const KEY = "k".repeat(64);
const dir = mkdtempSync(join(tmpdir(), "palm-reports-"));
const env = { DB: d1(join(dir, "db")), DEV_KEY: KEY };
const server = await serve(env);
const url = `http://127.0.0.1:${server.address().port}`;
const call = async (path, method = "GET", body, key = KEY) => {
  const r = await fetch(`${url}/${path}`, { method, headers: key ? { Authorization: `Bearer ${key}` } : {}, body: typeof body === "string" ? body : body && JSON.stringify(body) });
  return [r.status, await r.json()];
};
const report = (n, more) => ({ key: String(n).padStart(32, "0"), title: "It broke", category: "install", description: "", steps: "", expected: "", actual: "", frequency: "once", version: "0.9.10", build: "abc", os: "Windows 11", runner: "Vodka 0.9.0", error: "boom", fingerprint: "00000000000000aa", files: { "application.log": "line one\nüñ 中文" }, ...more });
const send = (r, key = null) => call("v1/reports", "POST", r, key);

try {
  // Sending needs no key, and a report sent again after a lost answer is not stored twice.
  const [made, { id }] = await send(report(1));
  assert.equal(made, 201);
  assert.match(id, /^P-[0-9A-Z]{8}$/);
  assert.deepEqual(await send(report(1)), [200, { id }]);
  const both = await Promise.all([send(report(2, { version: "0.9.9", title: "Again\u001b[31m" })), send(report(2, { version: "0.9.9" }))]);
  assert.equal(both[0][1].id, both[1][1].id);

  // A suggested feature comes the same way and is found by its category.
  const [idea, { id: wish }] = await send(report(5, { title: "A dark map", category: "idea", error: "", fingerprint: "", files: {} }));
  assert.equal(idea, 201);
  assert.deepEqual((await call("v1/reports?category=idea"))[1].reports.map((r) => r.id), [wish]);
  await call(`v1/reports/${wish}`, "DELETE");

  // What is not a report is refused.
  for (const bad of [report(3, { title: " " }), report(3, { category: "x" }), report(3, { frequency: 1 }), report(3, { key: "../x" }), report(3, { files: { "../x.log": "" } }), report(3, { files: { "a.exe": "" } }), report(3, { files: { "a.log": 1 } }), "no json", "[]"])
    assert.equal((await send(bad))[0], 400, JSON.stringify(bad));
  assert.equal((await send(report(3, { files: { "a.log": "x".repeat(1_600_000) } })))[0], 413);

  // Everything but sending needs the right key, and nothing opens while none is set.
  for (const [path, method] of [["v1/reports"], [`v1/reports/${id}`], [`v1/reports/${id}`, "PATCH"], [`v1/reports/${id}`, "DELETE"], ["v1/groups"]])
    for (const key of [null, "wrong", KEY + "k"]) assert.equal((await call(path, method, method === "PATCH" ? {} : undefined, key))[0], 401);
  env.DEV_KEY = undefined;
  assert.equal((await call("v1/reports", "GET", undefined, "undefined"))[0], 401);
  env.DEV_KEY = KEY;

  // Read back, with files as they were sent and without control characters in the fields.
  const [, one] = await call(`v1/reports/${id}`);
  assert.equal(one.files["application.log"], "line one\nüñ 中文");
  assert.equal(one.status, "new");
  const ids = async (q) => (await call(`v1/reports?${q}`))[1].reports.map((r) => r.title);
  assert.deepEqual(await ids("version=0.9.9"), ["Again[31m"]);
  assert.equal((await ids("q=BOOM&category=install&status=open")).length, 2);
  assert.equal((await ids("q=%25")).length, 0, "a search is no pattern");
  assert.equal((await ids("category=ui")).length, 0);

  // Status, fix and notes.
  assert.equal((await call(`v1/reports/${id}`, "PATCH", { status: "nope" }))[0], 400);
  assert.equal((await call("v1/reports/P-22222222", "PATCH", { status: "new" }))[0], 404);

  // The same through the command Claude Code uses.
  const config = join(dir, "config.json");
  writeFileSync(config, JSON.stringify({ url, key: KEY }));
  const script = join(import.meta.dirname, "..", "scripts", "reports.mjs");
  const run = async (...args) => (await promisify(execFile)(process.execPath, [script, ...args], { env: { ...process.env, PALM_REPORTS_CONFIG: config } })).stdout;
  assert.match(await run("list"), /same error x2[\s\S]*2 reports/);
  const kept = join(import.meta.dirname, "..", ".reports", id);
  try {
    await run("get", id);
    assert.equal(readFileSync(join(kept, "application.log"), "utf8"), "line one\nüñ 中文");
    assert.equal(JSON.parse(readFileSync(join(kept, "summary.json"), "utf8")).title, "It broke");
    assert.match(await run("set", id, "--status", "resolved", "--fix", "abc123", "--fixed-in", "1.0.0", "--note", "a note"), /resolved, fixed by abc123 in 1\.0\.0, 1 notes/);
    assert.match(await run("groups"), /2 reports, 1 open {2}install {2}Palm (0\.9\.10, 0\.9\.9|0\.9\.9, 0\.9\.10)[\s\S]*fixed: abc123 in 1\.0\.0/);
    assert.doesNotMatch(await run("list"), new RegExp(id));
    await assert.rejects(run("delete", id), /--yes/);
    await run("delete", id, "--yes");
    assert.equal(existsSync(kept), false);
  } finally {
    rmSync(kept, { recursive: true, force: true });
  }
  assert.equal((await call(`v1/reports/${id}`))[0], 404);
  writeFileSync(config, JSON.stringify({ url, key: "wrong" }));
  await assert.rejects(run("list"), /401/);

  // A flood is stopped, by address and for everyone together.
  env.LIMIT = { limit: async () => ({ success: false }) };
  assert.equal((await send(report(4)))[0], 429);
  delete env.LIMIT;
  const codes = [];
  for (let n = 10; n < 312; n++) codes.push((await send(report(n)))[0]);
  assert.deepEqual([codes[0], codes.at(-1)], [201, 429]);

  // The page holds no data and runs no script but its own.
  const page = await fetch(url);
  assert.match(page.headers.get("Content-Security-Policy"), /default-src 'none'; script-src 'nonce-/);
  assert.doesNotMatch(await page.text(), /NONCE|It broke/);
  console.log("reports: all fine");
} finally {
  server.close();
  server.closeAllConnections();
}
