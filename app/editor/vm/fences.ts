/**
 * Finds the diagram code blocks of a markdown document the way the editor
 * reads it, for scripts/vm-check.ts.
 */
import markdownit from "markdown-it";
import alphaLists from "@shared/editor/rules/alphaLists";
import markdownTables from "@shared/editor/rules/tables";
import {
  isVmDiagramLanguage,
  type VmDiagramLanguage,
} from "@shared/editor/lib/vmDiagram";

export interface DiagramBlock {
  language: VmDiagramLanguage;
  text: string;
  /** Line of the opening fence, or of the table row that holds it. */
  line: number;
}

/**
 * @param markdown the document source.
 * @returns the diagram blocks in the order they appear.
 */
export function findDiagramBlocks(markdown: string): DiagramBlock[] {
  const parser = markdownit("default", {
    breaks: false,
    html: false,
    linkify: false,
  })
    .use(alphaLists)
    .use(markdownTables);
  const blocks: DiagramBlock[] = [];
  let line = 1;

  for (const token of parser.parse(markdown, {})) {
    // A fence inside a table cell is parsed on its own: keep the row's line.
    if (token.map && !(token.type === "fence" && token.level === 0)) {
      line = Math.max(line, token.map[0] + 1);
    }
    if (token.type !== "fence") {
      continue;
    }
    // As CodeFence reads the info string.
    const language = token.info.replace(/`/g, "").trim().split(/\s/)[0];
    if (isVmDiagramLanguage(language)) {
      blocks.push({
        language,
        text: token.content.replace(/\n$/, ""),
        line: token.map ? Math.max(line, token.map[0] + 1) : line,
      });
    }
  }
  return blocks;
}
