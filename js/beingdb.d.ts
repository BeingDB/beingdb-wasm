/** Which versions this runtime was built from, and what it can load. */
export interface Version {
  /** This package. */
  beingdbWasm: string;
  /** The BeingDB release whose engine it contains. */
  beingdb: string;
  beingdbCommit: string;
  /** The query language, e.g. "beingdb-dsl/1". */
  language: string;
  /** The `beingdb export` format it loads. */
  exportFormat: string;
  exportFormatVersion: number;
}

export const version: Version;

/** Thrown when the runtime cannot start, a dataset cannot be loaded, or none is loaded yet. */
export class BeingDBError extends Error {
  /** "runtime_failed", "invalid_export", "not_loaded" or "runtime_exception" */
  code: string;
}

export interface LoadSummary {
  predicates: number;
  facts: number;
  entries: number;
  environmentFingerprint: string;
  languageVersion: string;
}

export interface Value {
  type: string;
  value: string;
}

export interface Predicate {
  name: string;
  arity: number;
  count: number;
  description?: string;
  arguments: { position: number; types: string[]; role?: string; semanticType?: string }[];
  examples: Value[][];
}

export interface Schema {
  predicates: Predicate[];
  environmentFingerprint: string;
  languageVersion: string;
}

export interface Problem {
  code: string;
  message: string;
  line?: number;
  column?: number;
  [detail: string]: unknown;
}

/** The query has a problem. */
export interface Invalid {
  status: "invalid";
  response: { valid: false; errors: Problem[]; warnings: Problem[]; [field: string]: unknown };
  /** Time spent in BeingDB, in milliseconds. */
  ms: number;
}

/** The query could not be run, or an argument was out of range. */
export interface Failed {
  status: "error";
  response: { error: { code: string; message: string } };
  ms: number;
}

export interface Ok<Response> {
  status: "ok";
  response: Response;
  ms: number;
}

export type Result<Response> = Ok<Response> | Invalid | Failed;

export interface Rows {
  variables: string[];
  /** One object per row, keyed by variable; null where an `optional` block did not match. */
  results: Record<string, Value | null>[];
  count: number;
  total: number;
  hasMore: boolean;
  truncated: boolean;
  warnings: Problem[];
  /** Present when nothing matched. */
  diagnostics?: Problem[];
  provablyEmpty?: boolean;
  repair?: Repair;
  language: string;
  languageVersion: string;
  environmentFingerprint: string;
}

export interface Repair {
  query: string;
  applied: { kind: string; [detail: string]: unknown }[];
}

export interface Validation {
  valid: true;
  variables: string[];
  projection: string[];
  distinct: boolean;
  warnings: Problem[];
  [field: string]: unknown;
}

export interface Diagnosis {
  valid: true;
  diagnostics: Problem[];
  provablyEmpty: boolean;
  repair?: Repair;
  warnings: Problem[];
  [field: string]: unknown;
}

export interface Explanation {
  valid: true;
  projection: string[];
  distinct: boolean;
  normalizedCoreQuery: { patterns: string[]; comparisons: string[] };
  plan: { operation: string; [detail: string]: unknown }[];
  planText: string;
  warnings: Problem[];
  [field: string]: unknown;
}

export interface Mentions {
  text: string;
  mentions: {
    text: string;
    start: number;
    end: number;
    match: "exact" | "label" | "alias" | "fuzzy" | "partial";
    candidateCount: number;
    candidates: { value: Value; literal: string; label?: string; facts: number; [field: string]: unknown }[];
  }[];
  [field: string]: unknown;
}

export interface About {
  value: Value;
  literal: string;
  label?: string;
  aliases: string[];
  facts: number;
  predicates: { predicate: string; position: number; description?: string; roles: string[] | null; count: number; facts: Value[][]; hasMore: boolean }[];
  [field: string]: unknown;
}

export interface BeingDB {
  readonly version: Version;
  /** Load the text of a `beingdb export` file, replacing any dataset already loaded. */
  load(exportText: string): Promise<LoadSummary>;
  /** Every predicate, with its types, count, examples and declarations. */
  predicates(): Promise<Schema>;
  query(dsl: string): Promise<Result<Rows>>;
  validate(dsl: string): Promise<Result<Validation>>;
  diagnose(dsl: string): Promise<Result<Diagnosis>>;
  explain(dsl: string): Promise<Result<Explanation>>;
  /** The stored values a text mentions; `candidates` is 1 to 50 (default 10). */
  resolve(text: string, candidates?: number): Promise<Result<Mentions>>;
  /** Every fact a value occurs in; `limit` is 1 to 100 per group (default 20). */
  about(value: string, limit?: number): Promise<Result<About>>;
}

/**
 * Start a BeingDB runtime. Each call starts a separate one, with its own dataset.
 * `runtime` is the URL of the directory holding main.bc.wasm.js (default: this module's).
 */
export function createBeingDB(options?: { runtime?: string | URL }): Promise<BeingDB>;
