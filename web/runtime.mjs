// The BeingDB runtime to test: the directory given as the first argument
// (prebuilt/), or this directory's fresh dune build.
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = process.argv[2];

export const label = dir ? "prebuilt runtime" : "built runtime";
export const runtime = dir ? pathToFileURL(path.resolve(dir) + path.sep) : new URL("./", import.meta.url);
