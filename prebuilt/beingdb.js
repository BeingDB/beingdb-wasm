// BeingDB in JavaScript: starts the WebAssembly runtime that sits next to this
// file and queries an exported dataset. See the README and beingdb.d.ts.
import { version } from "./version.js";

export { version };

export class BeingDBError extends Error {
  constructor({ code, message }) {
    super(message);
    this.name = "BeingDBError";
    this.code = code;
  }
}

const isNode = Boolean(globalThis.process?.versions?.node);

// The runtime announces itself through one global callback, so runtimes start one at a time.
let starting = Promise.resolve();

export function createBeingDB({ runtime = new URL("./", import.meta.url) } = {}) {
  const base = String(runtime).replace(/\/?$/, "/");
  const url = new URL("main.bc.wasm.js", new URL(base, globalThis.document?.baseURI ?? import.meta.url));
  const started = starting.then(() => start(url));
  starting = started.catch(() => {});
  return started;
}

async function start(url) {
  const { BeingDB, onBeingDBReady } = globalThis;
  const done = new AbortController();
  try {
    const raw = await new Promise((resolve, reject) => {
      globalThis.onBeingDBReady = resolve;
      if (isNode) startInNode(url);
      else startInBrowser(url, reject, done.signal);
    });
    return wrap(raw);
  } finally {
    done.abort();
    Object.assign(globalThis, { BeingDB, onBeingDBReady });
  }
}

function startInBrowser(url, reject, signal) {
  const fail = (detail) => reject(new BeingDBError({ code: "runtime_failed", message: `The BeingDB runtime did not start: ${detail}` }));
  // The runtime starts asynchronously, so a missing or unsupported .wasm only shows up as an unhandled rejection.
  window.addEventListener(
    "unhandledrejection",
    ({ reason }) => {
      if (/wasm|webassembly/i.test(`${reason?.name} ${reason} ${reason?.stack}`)) fail(reason?.message ?? reason);
    },
    { signal },
  );
  const script = document.createElement("script");
  script.src = url.href;
  script.onload = () => script.remove();
  script.onerror = () => {
    script.remove();
    fail(`could not load ${url.href}`);
  };
  document.head.append(script);
}

// The generated loader is a CommonJS script that finds its .wasm next to require.main.
function startInNode(url) {
  const builtin = (name) => process.getBuiltinModule(name);
  const file = builtin("node:url").fileURLToPath(url);
  const require = builtin("node:module").createRequire(file);
  require.main = { filename: file };
  builtin("node:vm").compileFunction(builtin("node:fs").readFileSync(file, "utf8"), ["require"], { filename: file })(require);
}

function wrap(raw) {
  let loaded = false;

  const invoke = (method, ...args) => {
    try {
      return JSON.parse(raw[method](...args));
    } catch (e) {
      return { error: { code: "runtime_exception", message: String(e?.message ?? e) } };
    }
  };
  const requireText = (name, text) => {
    if (typeof text !== "string") throw new TypeError(`${name} must be a string, not ${text === null ? "null" : typeof text}`);
  };
  const requireLoaded = () => {
    if (!loaded) throw new BeingDBError({ code: "not_loaded", message: "No dataset is loaded: call load() first." });
  };
  const run = async (method, name, text, ...rest) => {
    requireLoaded();
    requireText(name, text);
    const t = performance.now();
    const response = invoke(method, text, ...rest);
    const ms = performance.now() - t;
    return { status: response.error ? "error" : response.valid === false ? "invalid" : "ok", response, ms };
  };

  return {
    version,
    async load(text) {
      requireText("The export", text);
      const summary = invoke("load", text);
      if (summary.error) throw new BeingDBError(summary.error);
      loaded = true;
      return summary;
    },
    async predicates() {
      requireLoaded();
      const schema = invoke("predicates");
      if (schema.error) throw new BeingDBError(schema.error);
      return schema;
    },
    query: (dsl) => run("query", "The query", dsl),
    validate: (dsl) => run("validate", "The query", dsl),
    diagnose: (dsl) => run("diagnose", "The query", dsl),
    explain: (dsl) => run("explain", "The query", dsl),
    resolve: (text, candidates) => run("resolve", "The text", text, candidates),
    about: (value, limit) => run("about", "The value", value, limit),
  };
}
