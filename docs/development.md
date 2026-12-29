# Developing BeingDB WASM

For working on BeingDB WASM itself. To use it, see the [README](../README.md).

## Run the tutorial locally

```sh
npm run dev
```

serves the tutorial and the explorer with the prebuilt runtime at
<http://localhost:8000/beingdb-wasm/tutorial/> and
<http://localhost:8000/beingdb-wasm/explorer/> (`npm run dev -- --port N` for
another port), under the same base path as GitHub Pages. It copies the pages
when it starts, so re-run it after editing them. See
[tutorial/README.md](../tutorial/README.md).

## Build from source

Building the runtime needs opam, Binaryen (`brew install binaryen`), Node >=
22.7, and BeingDB checked out next to this repository. Only BeingDB's portable
runtime sources are used (`vendor/beingdb_runtime` is a committed symlink to
`../beingdb/lib/runtime`); nothing native is compiled.

```sh
git clone https://github.com/beingdb/beingdb.git      # next to beingdb-wasm
cd beingdb-wasm
opam switch create . ocaml-base-compiler.5.4.0 --no-install
eval $(opam env)
opam install dune lwt yojson digestif js_of_ocaml wasm_of_ocaml-compiler conf-binaryen alcotest
```

| Command | What it does |
|---|---|
| `npm test` | `dune test` (unit tests; WASM parity with native goldens and every tutorial lesson, for both the fresh build and `prebuilt/`), then `node scripts/maintain.mjs check` |
| `npm run tutorial` | Release build from source, assemble `dist/site/`, serve it at <http://localhost:8000/beingdb-wasm/tutorial/> |
| `npm run build:tutorial` | Release build (one WASM module, which Safari requires), then assemble `dist/site/` |
| `npm run verify:tutorial` | Check `dist/site/` (tutorial and explorer) in headless Chrome under `/beingdb-wasm/` |
| `npm run deploy` | Run the GitHub Pages workflow on `main` (needs `gh`) |
| `npm run update-runtime` | Rebuild the release runtime into `prebuilt/` |
| `npm run update-module` | Copy the JavaScript module (`js/`) and version into `prebuilt/`, without rebuilding |
| `npm run test:prebuilt` | The Node tests against `prebuilt/` only (no OCaml) |
| `npm run update-demo-data` | Regenerate the bundled REWIND dataset (see below) |

`dune build` alone builds the runtime and the pages in `_build/default/web`
(API demo and parity pages) and `_build/default/tutorial`; serve them with
`python3 -m http.server 8000 -d _build/default` (use `dune build --profile
release` for Safari).

[`.github/workflows/pages.yml`](../.github/workflows/pages.yml) tests, builds and
verifies the site on pull requests. Deployment to GitHub Pages is manual, from
`main` (`npm run deploy`). See [tutorial/README.md](../tutorial/README.md#deploy).

## The prebuilt runtime

[prebuilt/](../prebuilt/) holds the release build of the runtime used by
`npm run bundle` and `npm run dev`, and
[prebuilt/runtime.json](../prebuilt/runtime.json) records the BeingDB commit, the
toolchain, file checksums and a hash of the runtime sources. `npm test` runs
the parity and lesson tests against it, and fails if its files do not match
`runtime.json`, if the runtime sources have changed since it was built, or if
CI's `BEINGDB_REF` pins a different BeingDB commit. Refresh it with:

```sh
npm run update-runtime    # refuses a ../beingdb with uncommitted changes (--allow-dirty to override)
npm test
```

then commit `prebuilt/` (and update `BEINGDB_REF` in `pages.yml` when moving
to a new BeingDB commit). Published sites keep the runtime they were bundled
with until they are re-bundled.

## Release

Set `version` in `package.json` and in the README's install command, run
`npm run update-module` and `npm test`, and commit. Then, on `main`:

```sh
git tag v0.6.1
git push origin v0.6.1
```

[`.github/workflows/release.yml`](../.github/workflows/release.yml) tests
`prebuilt/`, packs it, installs the archive in an empty project to check it,
and publishes it with its checksum.

## Layout

```
src/                 portable OCaml: Session (query/introspection), Export_reader
js/                  the JavaScript module and its types
web/                 WASM entry point, API demo page, parity page, Node tests
explorer/            the deployable query page (bundled by `npm run bundle`)
tutorial/            interactive tutorial; ui.js and format.js are shared with the explorer
prebuilt/            prebuilt release runtime (generated)
data/                bundled REWIND dataset and its metadata (generated)
fixtures/            shared REWIND queries + goldens from native BeingDB
scripts/site.mjs     static sites: bundle, dev, build, serve, verify, deploy
scripts/maintain.mjs maintainer: update-demo-data, update-runtime, check
native/              Irmin Pack vs export parity test (needs Irmin Pack; separate dune root)
vendor/              symlink to ../beingdb/lib/runtime
```

## The bundled REWIND dataset

The tutorial and the tests use a bundled export of the
[REWIND interviews](https://github.com/beingdb/beingdb-rewind-interviews)
([data/rewind.browser.json](../data/rewind.browser.json)), with goldens recorded
from native BeingDB ([fixtures/rewind_golden.json](../fixtures/rewind_golden.json))
and metadata ([data/rewind.browser.meta.json](../data/rewind.browser.meta.json):
checksum, `environmentFingerprint`, counts, provenance). Regenerate all three
when the REWIND facts or BeingDB's pack format change:

```sh
npm run update-demo-data
```

This works in a temporary directory and does not modify the facts or any
existing pack store:

1. builds native BeingDB, and its `test/native_responses.exe`, in `../beingdb`;
2. clones the REWIND facts and compiles them into a fresh pack;
3. exports it with `beingdb export`;
4. runs `native_responses.exe` on the pack to record the goldens
   (`fixtures/make_golden.mjs`), which include its `environmentFingerprint`;
5. installs the dataset, its metadata and the goldens together;
6. validates: `dune build`; `dune test` (the built and prebuilt runtimes load
   the data and reproduce every golden and every tutorial lesson); the native
   Irmin Pack vs export parity test; `node scripts/maintain.mjs check`.

If anything fails before step 5, nothing in the repository changes. If
validation fails after it, the three files are still consistent with each
other: fix what failed (for example a tutorial lesson whose expected rows
changed), or revert with `git checkout -- data fixtures`.

| Option | Environment variable | |
|---|---|---|
| `--source URL` or `--source DIR` | `REWIND_SOURCE` | Facts to compile: a Git URL (default `https://github.com/beingdb/beingdb-rewind-interviews.git`), or a local checkout (imported with `beingdb import`, including uncommitted changes, which are recorded as `dirty`) |
| `--pack DIR` | `BEINGDB_PACK` | Export an already compiled pack instead (its source is then not recorded) |
| | `BEINGDB_OPAM_SWITCH` | opam switch with native BeingDB's dependencies (default: the switch opam selects in `../beingdb`) |

Requirements: BeingDB checked out at `../beingdb` (the `native/vendor`
symlinks point there), opam, and native BeingDB's dependencies (Irmin) in an
opam switch, for example `(cd ../beingdb && opam install . --deps-only)`.
This repository's own switch does not need Irmin.

`npm test` fails, naming `npm run update-demo-data`, if the data file, its
metadata and the goldens do not agree. When the command reports a changed
fingerprint, [beingdb-chatbot](https://github.com/beingdb/beingdb-chatbot)'s
benchmark questions, which pin it, need updating separately.

The command wraps these steps, which can help with debugging. With a compiled
pack at `PACK` and native BeingDB's opam switch `SWITCH`:

```sh
beingdb export --pack PACK -o data/rewind.browser.json
node fixtures/make_golden.mjs ../beingdb/_build/default/test/native_responses.exe PACK
BEINGDB_PACK=PACK opam exec --switch=SWITCH -- dune test --root native   # Irmin Pack vs export parity
```

Only `npm run update-demo-data` writes `data/rewind.browser.meta.json`, so
after manual steps, run it (with `--pack PACK`) to bring all three files back
in line.
