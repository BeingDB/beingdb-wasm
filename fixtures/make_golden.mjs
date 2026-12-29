// Record native BeingDB responses (Controller + Irmin Pack) as goldens, using
// BeingDB's test program test/native_responses.exe.
// `npm run update-demo-data` runs this. By hand:
//   node fixtures/make_golden.mjs NATIVE_RESPONSES_EXE PACK_DIR [OUT_FILE]
// OUT_FILE defaults to fixtures/rewind_golden.json.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const [program, pack, outFile] = process.argv.slice(2);
if (!program || !pack) {
  console.error("usage: node fixtures/make_golden.mjs NATIVE_RESPONSES_EXE PACK_DIR [OUT_FILE]");
  process.exit(64);
}
const dir = new URL(".", import.meta.url);
const out = outFile ?? new URL("rewind_golden.json", dir);
const fixture = (name) => JSON.parse(readFileSync(new URL(name, dir), "utf8"));

const queries = fixture("rewind_queries.json");
const diagnoseQueries = fixture("rewind_diagnose_queries.json");
// validate/explain: the diagnose queries (valid and invalid) plus plan-shaped ones.
const checkedQueries = [...diagnoseQueries, ...fixture("rewind_plan_queries.json")];
const lookups = fixture("rewind_lookup_queries.json");

const golden = { predicates: null, queries: {}, diagnose: {}, validate: {}, explain: {}, resolve: {}, about: {} };
const requests = [
  { group: "predicates", request: { op: "predicates" } },
  ...queries.map(({ name, query }) => ({ group: "queries", name, request: { op: "execute", query } })),
  ...diagnoseQueries.map(({ name, query }) => ({ group: "diagnose", name, request: { op: "diagnose", query } })),
  ...checkedQueries.flatMap(({ name, query }) => ["validate", "explain"].map((op) => ({ group: op, name, request: { op, query } }))),
  ...lookups.resolve.map(({ name, ...request }) => ({ group: "resolve", name, request: { op: "resolve", ...request } })),
  ...lookups.about.map(({ name, ...request }) => ({ group: "about", name, request: { op: "about", ...request } })),
];

const run = spawnSync(program, [pack], {
  input: requests.map((r) => JSON.stringify(r.request)).join("\n"),
  encoding: "utf8",
  maxBuffer: 256 * 1024 * 1024,
});
if (run.error || run.status !== 0) {
  console.error(run.error?.message ?? run.stderr);
  process.exit(1);
}
const responses = run.stdout.trimEnd().split("\n").map((line) => JSON.parse(line));
if (responses.length !== requests.length) {
  console.error(`expected ${requests.length} responses, got ${responses.length}`);
  process.exit(1);
}
requests.forEach(({ group, name }, i) => {
  if (name === undefined) golden[group] = responses[i];
  else golden[group][name] = responses[i];
});

writeFileSync(out, JSON.stringify(golden, null, 1) + "\n");
const count = (group) => Object.keys(golden[group]).length;
console.log(
  `wrote ${count("queries")} query, ${count("diagnose")} diagnose, ${count("validate")} validate/explain ` +
    `and ${count("resolve") + count("about")} lookup goldens`,
);
