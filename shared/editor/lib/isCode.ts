import type { Node } from "prosemirror-model";
import { isVmDiagramLanguage } from "./vmDiagram";

export function isCode(node: Node) {
  return node.type.name === "code_block" || node.type.name === "code_fence";
}

/**
 * Returns true if the node is a code block drawn as a diagram: Mermaid (both
 * "mermaid" and "mermaidjs") or, in the VM fork, a VM diagram language such as
 * "flow" (see vmDiagram.ts).
 *
 * @param node The node to check.
 * @returns true if the node is a Mermaid code block.
 */
export function isMermaid(node: Node) {
  return (
    isCode(node) &&
    (node.attrs.language === "mermaid" ||
      node.attrs.language === "mermaidjs" ||
      isVmDiagramLanguage(node.attrs.language))
  );
}
