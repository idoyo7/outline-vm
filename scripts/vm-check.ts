/**
 * Manual check: validates and renders every diagram code block (```flow, seq,
 * lane, kpis, badge, bar, svg) in the given markdown files, the same way the editor
 * does. Use it before uploading a wiki document. Use scripts/vm-check.sh.
 */
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body></body>");
console.warn = () => undefined;
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  DOMParser: dom.window.DOMParser,
  Node: dom.window.Node,
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { parseSpec } = require("~/editor/vm/spec");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { renderVmDiagram } = require("~/editor/vm/render");

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { findDiagramBlocks } = require("~/editor/vm/fences");

let failed = 0;
let checked = 0;
for (const file of process.argv.slice(2)) {
  for (const block of findDiagramBlocks(readFileSync(file, "utf8"))) {
    const { language, text, line } = block;
    checked++;
    try {
      // An svg block is markup; the renderer validates it.
      if (language !== "svg") {
        parseSpec(language, text);
      }
      const el = renderVmDiagram(language, text) as HTMLElement;
      console.log(
        `ok   ${file}:${line} ${language} (${el.querySelectorAll("*").length} elements)`
      );
    } catch (error) {
      failed++;
      console.log(
        `ERR  ${file}:${line} ${language}: ${(error as Error).message}`
      );
    }
  }
}
console.log(`checked ${checked}, failed ${failed}`);
process.exit(failed ? 1 : 0);
