// The JavaScript module's own behaviour: starting, loading, statuses, optional
// arguments, bad input, and separate runtimes.
// Usage: node api.mjs [path/to/runtime directory]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BeingDBError, createBeingDB, version } from "../js/beingdb.js";
import { label, runtime } from "./runtime.mjs";

const data = readFileSync(new URL("../data/rewind.browser.json", import.meta.url), "utf8");
const fails = (code) => (e) => e instanceof BeingDBError && e.code === code;
const count = "find count(W)\nwhere\n  created_by(W, kevin_atherton)";

const before = Object.keys(globalThis);
const beingdb = await createBeingDB({ runtime });
assert.equal(globalThis.BeingDB, undefined, "the runtime's global is not left behind");
assert.deepEqual(Object.keys(globalThis).filter((k) => !before.includes(k) && globalThis[k] !== undefined), []);
assert.equal(beingdb.version, version);
assert.match(version.beingdb, /^\d+\.\d+\.\d+$/);

// Nothing answers before a dataset is loaded, and a failed load loads nothing.
for (const call of ["query", "validate", "diagnose", "explain", "resolve", "about", "predicates"])
  await assert.rejects(beingdb[call]("person"), fails("not_loaded"), call);
await assert.rejects(beingdb.load("{"), fails("invalid_export"));
await assert.rejects(beingdb.load(JSON.stringify({ ...JSON.parse(data), formatVersion: 999 })), fails("invalid_export"));
await assert.rejects(beingdb.query(count), fails("not_loaded"));

const summary = await beingdb.load(data);
assert.equal(summary.languageVersion, version.language);
assert.equal(JSON.parse(data).format, version.exportFormat);
assert.equal(JSON.parse(data).formatVersion, version.exportFormatVersion);
assert.equal((await beingdb.predicates()).predicates.length, summary.predicates);

const ok = await beingdb.query(count);
assert.equal(ok.status, "ok");
assert.equal(ok.response.results[0]["count(W)"].value, "12");
assert.equal(typeof ok.ms, "number");

const invalid = await beingdb.query("find W\nwhere\n  created_bi(W, A)");
assert.equal(invalid.status, "invalid");
assert.equal(invalid.response.errors[0].code, "unknown_predicate");
for (const call of ["validate", "diagnose", "explain"]) {
  assert.equal((await beingdb[call](count)).status, "ok", call);
  assert.equal((await beingdb[call]("find")).status, "invalid", call);
}
const tooLong = await beingdb.query("x".repeat(25000));
assert.equal(tooLong.status, "error");
assert.equal(tooLong.response.error.code, "query_too_long");

// Optional arguments may be left out.
const mentions = await beingdb.resolve("What did Judith Goddard make?");
assert.equal(mentions.response.mentions[0].candidates[0].literal, "judith_goddard");
assert.equal((await beingdb.about("judith_goddard")).response.facts, 45);
assert.equal((await beingdb.about("judith_goddard", 2)).response.predicates[0].facts.length <= 2, true);
assert.equal((await beingdb.resolve("Hall", 0)).response.error.code, "invalid_parameter");

for (const bad of [undefined, null, 42, {}]) await assert.rejects(beingdb.query(bad), TypeError);
await assert.rejects(beingdb.load(JSON.parse(data)), TypeError);
assert.equal((await beingdb.query(count)).status, "ok", "still working after bad input");

// Runtimes started together are separate.
const [first, second] = await Promise.all([createBeingDB({ runtime }), createBeingDB({ runtime })]);
await first.load(data);
await assert.rejects(second.query(count), fails("not_loaded"));
assert.equal((await first.query(count)).status, "ok");

console.log(`JavaScript module checks passed (${label}): beingdb-wasm ${version.beingdbWasm}, BeingDB ${version.beingdb}`);
