import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderVmDiagram } from "./render";

/**
 * Specs copied from the blog (study-hugo), among them the linear lanes whose
 * axis max is in the millions or billions. scripts/vm-blog-specs.sh checks all
 * of the blog's specs.
 */
const FIXTURES: [string, "flow" | "seq" | "lane"][] = [
  ["flow-tiering.json", "flow"],
  ["seq-moved-ask.json", "seq"],
  ["lane-linear-kibibytes.json", "lane"],
  ["lane-linear-xid-age.json", "lane"],
  ["lane-linear-rows.json", "lane"],
];

describe("blog spec fixtures", () => {
  it.each(FIXTURES)("draws %s", (file, language) => {
    const text = readFileSync(join(__dirname, "fixtures", file), "utf8");
    expect(renderVmDiagram(language, text).querySelector("svg")).not.toBeNull();
  });
});
