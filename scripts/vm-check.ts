/**
 * Manual check: validates and renders every diagram code block (```flow, seq,
 * lane, kpis, badge, bar) in the given markdown files, the same way the editor
 * does. Use it before uploading a wiki document. Use scripts/vm-check.sh.
 */
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body></body>");
console.warn = () => undefined;
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { parseSpec } = require("~/editor/vm/spec");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { renderVmDiagram } = require("~/editor/vm/render");

const FENCE = /^```(flow|seq|lane|kpis|badge|bar)[ \t]*$/;
let failed = 0;
let checked = 0;
for (const file of process.argv.slice(2)) {
  const lines = readFileSync(file, "utf8").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = FENCE.exec(lines[i]);
    if (!m) {
      continue;
    }
    const start = i + 1;
    let end = start;
    while (end < lines.length && lines[end] !== "```") {
      end++;
    }
    const text = lines.slice(start, end).join("\n");
    checked++;
    try {
      parseSpec(m[1], text);
      const el = renderVmDiagram(m[1], text) as HTMLElement;
      console.log(`ok   ${file}:${i + 1} ${m[1]} (${el.querySelectorAll("*").length} elements)`);
    } catch (error) {
      failed++;
      console.log(`ERR  ${file}:${i + 1} ${m[1]}: ${(error as Error).message}`);
    }
    i = end;
  }
}
console.log(`checked ${checked}, failed ${failed}`);
process.exit(failed ? 1 : 0);
