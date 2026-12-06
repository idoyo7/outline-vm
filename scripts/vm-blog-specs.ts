/**
 * Manual check: runs every diagram spec of the study-hugo blog through the
 * editor's validator and renderer. Not part of the test suite (it reads a path
 * outside this repository). Use scripts/vm-blog-specs.sh.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body></body>");
// The engines warn about specs they draw anyway (a segment past the axis max).
console.warn = () => undefined;
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
});

type Lang = "flow" | "seq" | "lane" | "kpis" | "badge" | "bar";
const root = process.argv[2];

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      yield* walk(path);
    } else {
      yield path;
    }
  }
}

/** Attributes of a Hugo shortcode: key="value" pairs and bare positionals. */
function args(raw: string) {
  const named: Record<string, string> = {};
  const positional: string[] = [];
  for (const m of raw.matchAll(/(\w+)="([^"]*)"|"([^"]*)"|(\S+)/g)) {
    if (m[1]) {
      named[m[1]] = m[2];
    } else {
      positional.push(m[3] ?? m[4]);
    }
  }
  return { named, positional };
}

async function main() {
  const { parseSpec } = await import("../app/editor/vm/spec");
  const { renderVmDiagram } = await import("../app/editor/vm/render");
  const cases: { label: string; lang: Lang; text: string }[] = [];

  const files = [...walk(join(root, "content"))];
  // The shortcode that cites a spec file decides its language (a seq spec may
  // sit in a _flow folder); the folder name is the fallback.
  // One file can be cited by several languages; each pair is checked.
  const cited = new Map<string, Set<Lang>>();
  for (const file of files.filter((f) => f.endsWith(".md"))) {
    const md = readFileSync(file, "utf8");
    for (const m of md.matchAll(
      /\{\{[<%]\s*(flow|seq|lane)\b[^>%]*\bsrc="([^"]+)"/g
    )) {
      const key = join(dirname(file), m[2]);
      cited.set(key, (cited.get(key) ?? new Set()).add(m[1] as Lang));
    }
  }
  // Every cited file is checked on its own, so a missing file or one outside
  // the _flow/_seq/_lane folders is not skipped. The folder scan adds the rest.
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const [file, langs] of cited) {
    if (!existsSync(file) || !statSync(file).isFile()) {
      missing.push(`${file}: cited by a shortcode but the file does not exist`);
      continue;
    }
    seen.add(file);
    for (const lang of langs) {
      cases.push({ label: file, lang, text: readFileSync(file, "utf8") });
    }
  }
  for (const file of files) {
    if (/\/_(flow|seq|lane)\/[^/]+\.json$/.test(file)) {
      if (!seen.has(file)) {
        const lang = file.match(/\/_(flow|seq|lane)\//)![1] as Lang;
        cases.push({ label: file, lang, text: readFileSync(file, "utf8") });
      }
    } else if (file.endsWith(".md")) {
      const md = readFileSync(file, "utf8");
      // Inline spec: {{< flow ... >}} JSON {{< /flow >}}
      for (const m of md.matchAll(
        /\{\{[<%]\s*(flow|seq|lane)\b(?![^>%]*\bsrc=)[^>%]*[>%]\}\}([\s\S]*?)\{\{[<%]\s*\/\1/g
      )) {
        cases.push({ label: `${file} (inline ${m[1]})`, lang: m[1] as Lang, text: m[2] });
      }
      const kpis: Record<string, unknown>[] = [];
      for (const m of md.matchAll(/\{\{[<%]\s*kpi\s+([^>%]*)[>%]\}\}/g)) {
        kpis.push(args(m[1]).named);
      }
      if (kpis.length) {
        cases.push({ label: `${file} (kpi x${kpis.length})`, lang: "kpis", text: JSON.stringify({ items: kpis }) });
      }
      const badges: Record<string, string>[] = [];
      for (const m of md.matchAll(/\{\{[<%]\s*badge\s+([^>%]*)[>%]\}\}/g)) {
        const { positional } = args(m[1]);
        badges.push({ text: positional[0], ...(positional[1] ? { tone: positional[1] } : {}) });
      }
      if (badges.length) {
        cases.push({ label: `${file} (badge x${badges.length})`, lang: "badge", text: JSON.stringify({ items: badges }) });
      }
      const rows: Record<string, unknown>[] = [];
      for (const m of md.matchAll(/\{\{[<%]\s*bar\s+([^>%]*)[>%]\}\}/g)) {
        const { positional } = args(m[1]);
        rows.push({ label: "row", a: positional[0], ...(positional[1] ? { b: positional[1] } : {}) });
      }
      if (rows.length) {
        cases.push({ label: `${file} (bar x${rows.length})`, lang: "bar", text: JSON.stringify({ rows }) });
      }
    }
  }

  const count: Record<string, number> = {};
  const failed: string[] = [...missing];
  if (cases.length === 0) {
    failed.push("no diagram specs found: nothing was checked");
  }
  // VM_BLOG_DUMP=<file> writes the drawn svg of every case, to compare runs.
  const dump: Record<string, string> = {};
  for (const c of cases) {
    count[c.lang] = (count[c.lang] ?? 0) + 1;
    try {
      parseSpec(c.lang, c.text);
      dump[`${c.label} [${c.lang}]`] = renderVmDiagram(c.lang, c.text).outerHTML;
    } catch (error) {
      failed.push(`${c.label} [${c.lang}]: ${(error as Error).message}`);
    }
  }
  if (process.env.VM_BLOG_DUMP) {
    writeFileSync(process.env.VM_BLOG_DUMP, JSON.stringify(dump));
  }
  console.log(`checked ${cases.length}`, count);
  console.log(`rejected ${failed.length}`);
  failed.forEach((f) => console.log(`  ${f.replace(root, "")}`));
  process.exitCode = failed.length ? 1 : 0;
}

void main();
