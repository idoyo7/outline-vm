import { Node } from "prosemirror-model";
import { parser, schema, serializer } from "../../test/editor";
import { codeLanguages, getLabelForLanguage } from "./code";
import { isMermaid } from "./isCode";
import {
  VM_DIAGRAM_LANGUAGES,
  getVmRenderer,
  isVmDiagramLanguage,
  setVmRenderer,
} from "./vmDiagram";
import { isLightboxNode } from "./Lightbox";

const codeFence = (language: string, text = "{}") =>
  Node.fromJSON(schema, {
    type: "code_fence",
    attrs: { language },
    content: [{ type: "text", text }],
  });

describe("vm diagram languages", () => {
  it.each(VM_DIAGRAM_LANGUAGES)("treats %s code fences as diagrams", (lang) => {
    expect(isVmDiagramLanguage(lang)).toBe(true);
    expect(isMermaid(codeFence(lang))).toBe(true);
    expect(codeLanguages[lang]?.lang).toBe(lang === "svg" ? "markup" : "json");
    expect(getLabelForLanguage(lang)).toBeTruthy();
  });

  it("keeps Mermaid and plain code detection unchanged", () => {
    expect(isMermaid(codeFence("mermaid"))).toBe(true);
    expect(isMermaid(codeFence("mermaidjs"))).toBe(true);
    expect(isMermaid(codeFence("json"))).toBe(false);
    expect(isMermaid(codeFence("flowchart"))).toBe(false);
    expect(isVmDiagramLanguage(undefined)).toBe(false);
  });

  it("only offers Mermaid, not VM diagrams, to the lightbox", () => {
    expect(isLightboxNode(codeFence("mermaid"))).toBe(true);
    expect(isLightboxNode(codeFence("flow"))).toBe(false);
  });

  it("round-trips a flow fence through markdown", () => {
    const markdown = '```flow\n{"nodes":[{"id":"a","label":"A"}]}\n```\n';
    const doc = parser.parse(markdown);

    expect(isMermaid(doc!.firstChild!)).toBe(true);
    expect(doc?.firstChild?.attrs.language).toBe("flow");
    expect(serializer.serialize(doc!)).toBe(markdown.trimEnd());
  });

  it("has no renderer until the browser registers one", () => {
    expect(getVmRenderer()).toBeUndefined();
    const fn = () => document.createElement("div");
    setVmRenderer(fn);
    expect(getVmRenderer()).toBe(fn);
    setVmRenderer(undefined);
  });
});
