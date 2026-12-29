# BeingDB WASM

**Query [BeingDB](https://github.com/beingdb/beingdb) facts in the web
browser. No server, nothing to install.**

BeingDB WASM is BeingDB's own query engine compiled to WebAssembly. It turns a
compiled BeingDB pack store into a static website: put the files on GitHub
Pages (or any static host) and anyone can browse the predicates and run
queries in their browser.

- **The real engine.** BeingDB's parser, validator, planner, evaluator,
  diagnostics and proven repairs run unchanged in the browser, and responses
  are tested to match native BeingDB exactly.
- **Static hosting.** No database server to run, secure or pay for. A site is
  a few small files plus your data.
- **Nothing to install for your users**, and nothing beyond Node for you: no
  OCaml, no Docker.
- **Private.** Queries run locally and never leave the page.
- **Read-only by design.** Facts are checked and compiled by BeingDB, not in the
  browser, so a site always shows exactly what was published. To change the
  facts, edit them in Git and publish again.
- **Small.** The runtime is 410 KB (140 KB gzipped). The REWIND example, with
  1,778 facts, is a 615 KB data file (200 KB gzipped).

## Try it

- **[REWIND interviews](https://beingdb.github.io/beingdb-rewind-interviews/explorer/)**:
  facts from artists' interviews, published with BeingDB WASM on GitHub
  Pages. It is the example to copy (see
  [Publish on GitHub Pages](#publish-on-github-pages)).
- **[Interactive tutorial](https://beingdb.github.io/beingdb-wasm/tutorial/)**:
  learn the BeingDB query language step by step, on the same data.

## Publish your own facts

You need a BeingDB export of your facts and Node >= 22.7.

**1. Export your facts with BeingDB.** BeingDB compiles a Git repository of
facts into a pack store, and `beingdb export` writes that pack as a single
file for the browser. See the BeingDB
[README](https://github.com/beingdb/beingdb#run-in-the-browser) for
installing BeingDB and compiling facts.

```sh
beingdb export --pack ./pack_store -o facts.browser.json
```

**2. Bundle it into a site.**

```sh
git clone https://github.com/beingdb/beingdb-wasm.git
cd beingdb-wasm
npm run bundle -- --data ../facts.browser.json --title "My facts" --out ../my-site
npm run preview -- ../my-site        # http://localhost:8000/
```

There are no npm dependencies, so there is no `npm install` step. The bundle
uses the prebuilt runtime in [prebuilt/](prebuilt/), and checks that your data
loads in it before writing anything.

**3. Publish the folder** on any static host: GitHub Pages, Netlify,
Cloudflare Pages, S3, or a plain web server. It is self-contained:

```
my-site/
  index.html, explorer.js, ui.js, format.js, style.css   the page
  beingdb.json                                           title, description, examples, data URL
  runtime/                                               BeingDB WASM runtime and its JavaScript module
  data/facts.browser.json                                your facts
```

To update the site, export again and re-run `npm run bundle` (it only
overwrites a directory it created).

### Configure the page: `beingdb.json`

```json
{
  "title": "My facts",
  "description": "Facts about ... Compiled from [my-facts](https://github.com/me/my-facts).",
  "data": "data/facts.browser.json",
  "examples": [
    { "title": "Works after 1970", "query": "find Work, Y\nwhere\n  year_created(Work, Y)\n  Y > 1970" }
  ]
}
```

| Field | |
|---|---|
| `title` | Page heading |
| `description` | Introductory text; supports `` `code` ``, `**bold**` and `[links](https://...)` |
| `data` | URL of the export, relative to the page or absolute |
| `examples` | Example queries, shown as buttons; the first is loaded into the editor |

Pass your own file with `npm run bundle -- --config beingdb.json ...`; the
bundle sets `data`. Without examples, the editor starts with a query over
the largest predicate.

### Data hosted elsewhere: `?data=`

The page also loads any export given in its URL, for example
`https://example.org/my-site/?data=https://example.org/other.browser.json`.
The configured title, description and examples are then not shown. Data on
another site must be served with CORS (GitHub Pages and
`raw.githubusercontent.com` are).

### Publish on GitHub Pages

If your facts live in a GitHub repository, the easiest way is
[beingdb-chatbot](https://github.com/beingdb/beingdb-chatbot#make-your-own-chatbot)'s
publishing workflow: it compiles the facts and publishes a chatbot, with this
explorer beside it, on every push. The
[REWIND interviews](https://github.com/beingdb/beingdb-rewind-interviews)
repository works this way.

To publish only the explorer, bundle into the repository's `docs/` folder and
commit it:

```sh
npm run bundle -- --data ../facts.browser.json --config ../my-facts/explorer.json --out ../my-facts/docs
```

Then set Settings > Pages > Source: "Deploy from a branch", `main`, `/docs`.
Re-export and re-bundle whenever the facts change.

### Versions

Export your facts with the BeingDB version the runtime was built from. It is
recorded in [prebuilt/runtime.json](prebuilt/runtime.json) (`beingdb.commit`).
The export is versioned (`format`, `formatVersion`); the runtime rejects a
file it cannot read, and `npm run bundle` checks that your file loads before
writing the site.

## The JavaScript API

The page is a thin layer over a JavaScript module, which you can use in your
own pages, or in Node >= 22.7:

```js
import { createBeingDB } from "./runtime/beingdb.js";

const beingdb = await createBeingDB();
await beingdb.load(await (await fetch("data/facts.browser.json")).text());

const { status, response } = await beingdb.query(`
find Work, Medium
where
  created_by(Work, kevin_atherton)
  uses_medium(Work, Medium)`);

if (status === "ok") console.table(response.results);
else console.log(response.errors ?? response.error);
```

`createBeingDB()` finds the runtime files next to `beingdb.js`; pass
`{ runtime: "https://example.org/runtime/" }` if they are elsewhere. Every
method returns a promise. Load once, query many times.

| Method | |
|---|---|
| `load(text)` | Load an export, replacing any earlier one. Returns its predicate and fact counts and its `environmentFingerprint` |
| `predicates()` | The schema of the loaded facts |
| `query(dsl)` | Run a query |
| `diagnose(dsl)`, `validate(dsl)`, `explain(dsl)` | Check a query without running it |
| `resolve(text, candidates)` | Find the stored values a text mentions |
| `about(value, limit)` | Every fact a value occurs in |

`load` and `predicates` return their answer directly. The others return
`{ status, response, ms }`, where `status` is:

- `"ok"`: `response` is the answer;
- `"invalid"`: the query has a problem, described in `response.errors`;
- `"error"`: the query could not be run, or an argument was out of range;
  see `response.error`.

So a mistake in a query is never thrown. What is thrown is a `BeingDBError`,
whose `code` is `runtime_failed` (the runtime could not start),
`invalid_export` (the file cannot be loaded), `not_loaded` (nothing is loaded
yet) or `runtime_exception`. TypeScript types are in
[js/beingdb.d.ts](js/beingdb.d.ts).

The responses are BeingDB's own, described in its
[API reference](https://github.com/beingdb/beingdb/blob/main/docs/api.md).
`version`, also exported by the module, says which BeingDB release, query
language and export format the runtime was built for.

### Use it from another project

Each [release](https://github.com/beingdb/beingdb-wasm/releases) has an
archive with the runtime, the module and its types, which npm can install by
URL. `package-lock.json` then pins its checksum.

```sh
npm install https://github.com/beingdb/beingdb-wasm/releases/download/v0.6.1/beingdb-wasm-0.6.1.tgz
```

In Node, `import { createBeingDB } from "beingdb-wasm"`. For a web page, copy
`node_modules/beingdb-wasm/prebuilt/` into your site and import its
`beingdb.js`.

## How it works

```
native BeingDB:  pack store         -> Irmin Pack reader -> Pack_layout -> query engine
BeingDB WASM:    beingdb export file -> Export_reader    -> Pack_layout -> query engine
```

`beingdb export` writes the pack's logical tree, the same `facts/`, `index/`
and `meta/` paths and values the native engine reads, as JSON. It is a
mechanical, deterministic copy: nothing is recompiled, and the pack stays the
source of truth. In the browser, a small reader
([src/export_reader.ml](src/export_reader.ml)) serves that tree to BeingDB's
unchanged runtime. The only other code here is the JavaScript bindings
([web/main.ml](web/main.ml)) and the pages. See
[docs/internals.md](docs/internals.md) for details and measurements.

## Browser support

Current Chrome and other Chromium browsers, Firefox and Safari. The release build used by
`npm run bundle` is a single WebAssembly module, which Safari requires; see
[docs/internals.md](docs/internals.md#browser-support-findings).

## Limitations

- The whole export is downloaded and held in memory. This suits small and
  medium datasets; very large packs would need chunked loading.
- There is no query timeout in the browser; the engine's limit on
  intermediate results still applies.

## More

- [docs/development.md](docs/development.md): build, test and release BeingDB WASM
  itself.
- [docs/internals.md](docs/internals.md): how it works in detail, with measurements.
- [tutorial/README.md](tutorial/README.md): the interactive tutorial.
