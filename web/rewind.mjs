// Load the real REWIND export into the WASM runtime (in Node) and check every
// fixture query and the schema against goldens recorded from native BeingDB.
// Also checks that the bundled dataset, its metadata and the goldens belong to
// the same `npm run update-demo-data` run.
// Usage: node rewind.mjs [path/to/runtime directory]   (default: this directory's build)
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createBeingDB } from "../js/beingdb.js";
import { label, runtime } from "./runtime.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const fixture = (name) => JSON.parse(read(`../fixtures/${name}.json`));
const queries = fixture("rewind_queries");
const golden = fixture("rewind_golden");
const diagnoseQueries = fixture("rewind_diagnose_queries");
const planQueries = fixture("rewind_plan_queries");
const lookupQueries = fixture("rewind_lookup_queries");
const meta = JSON.parse(read("../data/rewind.browser.meta.json"));
const text = read("../data/rewind.browser.json");
const STALE =
  "data/rewind.browser.json, data/rewind.browser.meta.json and fixtures/rewind_golden.json are out of sync; " +
  "regenerate them together with `npm run update-demo-data` (see README)";

// Row order is unspecified; compare results as a sorted multiset.
const normalize = (r) => (r.results ? { ...r, results: r.results.map((x) => JSON.stringify(x)).sort() } : r);

const beingdb = await createBeingDB({ runtime });
const times = [];
const check = async (name, expected, result) => {
  const { response, ms } = await result;
  times.push(`${name}=${ms.toFixed(1)}ms`);
  assert.deepEqual(normalize(response), normalize(expected), name);
};

assert.equal(createHash("sha256").update(text).digest("hex"), meta.sha256, `data file checksum: ${STALE}`);
assert.equal(golden.predicates.environmentFingerprint, meta.environmentFingerprint, `golden fingerprint: ${STALE}`);
const t = performance.now();
const summary = await beingdb.load(text);
const loadMs = performance.now() - t;
// The fingerprint is computed by BeingDB from the loaded data, so this pins data, metadata and goldens together.
assert.equal(summary.environmentFingerprint, meta.environmentFingerprint, `loaded fingerprint: ${STALE}`);
assert.equal(summary.predicates, meta.predicates, `predicate count: ${STALE}`);
assert.equal(summary.facts, meta.facts, `fact count: ${STALE}`);

const schema = await beingdb.predicates();
assert.deepEqual(schema, golden.predicates);

// Declared predicate metadata from the pack reaches the schema.
const declared = Object.values(JSON.parse(text).tree.meta).map((m) => JSON.parse(m).declaration).filter(Boolean);
const described = schema.predicates.filter((p) => p.description).length;
const withRoles = schema.predicates.filter((p) => p.arguments.some((a) => a.role)).length;
assert.equal(described, declared.filter((d) => d.description).length, "descriptions exposed");
assert.equal(withRoles, declared.filter((d) => d.arguments).length, "argument roles exposed");
const createdBy = schema.predicates.find((p) => p.name === "created_by");
assert.deepEqual(createdBy.arguments.map((a) => a.role), ["Work", "Artist"]);
assert.match(createdBy.description, /artist/);

for (const { name, query } of queries) await check(name, golden.queries[name], beingdb.query(query));
for (const { name, query } of diagnoseQueries) await check(`diagnose:${name}`, golden.diagnose[name], beingdb.diagnose(query));
for (const { name, query } of [...diagnoseQueries, ...planQueries]) {
  await check(`validate:${name}`, golden.validate[name], beingdb.validate(query));
  await check(`explain:${name}`, golden.explain[name], beingdb.explain(query));
}
for (const { name, text, candidates } of lookupQueries.resolve) await check(`resolve:${name}`, golden.resolve[name], beingdb.resolve(text, candidates));
for (const { name, value, limit } of lookupQueries.about) await check(`about:${name}`, golden.about[name], beingdb.about(value, limit));

console.log(
  `REWIND parity passed (${label}): ${JSON.stringify(summary)} load=${loadMs.toFixed(0)}ms ` +
    `descriptions=${described}/${schema.predicates.length} roles=${withRoles}/${schema.predicates.length} responses=${times.length}`,
);
console.log(times.join(" "));
