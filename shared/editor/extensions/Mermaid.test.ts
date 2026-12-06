import type { Node } from "prosemirror-model";
import type { Editor } from "../../../app/editor";
import { setVmRenderer } from "../lib/vmDiagram";
import { MermaidRenderer } from "./Mermaid";

vi.mock("i18next", () => ({ t: (key: string) => key }));

vi.mock("pele/lazy", () => ({
  detectType: () => "flowchart",
  registered: () => true,
  render: () => ({ svg: "<svg data-pele></svg>" }),
  renderAsync: async () => ({ svg: "<svg data-pele></svg>" }),
}));

// jsdom has no innerText; like a browser, setting it replaces the children.
const hasDom = typeof document !== "undefined";
if (hasDom) {
  Object.defineProperty(HTMLElement.prototype, "innerText", {
    configurable: true,
    get() {
      return this.textContent;
    },
    set(value: string) {
      this.textContent = value;
    },
  });
}

const editor = {
  props: { theme: { fontFamily: "sans", fontFamilyMono: "mono" } },
} as unknown as Editor;

const block = (language: string, text: string) => ({
  node: { textContent: text, attrs: { language } } as unknown as Node,
  pos: 0,
});

/** A VM renderer whose results are released by the test. */
function deferredRenderer() {
  const releases: Array<() => void> = [];
  setVmRenderer((language, text) => {
    const diagram = document.createElement("figure");
    diagram.className = `vm-${language}`;
    diagram.textContent = text;
    return new Promise<HTMLElement>((resolve) =>
      releases.push(() => resolve(diagram))
    );
  });
  return releases;
}

// Needs a DOM: runs in the shared-jsdom project, skipped in shared-node.
describe.skipIf(!hasDom)("MermaidRenderer with a slow VM render", () => {
  afterEach(() => setVmRenderer(undefined));

  it("keeps the empty state when the body is cleared during the render", async () => {
    const releases = deferredRenderer();
    const renderer = new MermaidRenderer(editor);

    const first = renderer.render(block("flow", '{"nodes":[]}'));
    await renderer.render(block("flow", ""));
    expect(renderer.element.textContent).toBe("Empty diagram");

    releases[0]();
    await first;

    expect(renderer.element.textContent).toBe("Empty diagram");
    expect(renderer.element.querySelector("figure")).toBeNull();
    expect(renderer.element.classList.contains("empty")).toBe(true);
  });

  it("keeps the cached mermaid drawing when the language changes during the render", async () => {
    const mermaidText = "graph TD\nA-->B";
    // Fill the shared cache with the mermaid drawing.
    await new MermaidRenderer(editor).render(block("mermaid", mermaidText));

    const releases = deferredRenderer();
    const renderer = new MermaidRenderer(editor);
    const first = renderer.render(block("flow", mermaidText));
    expect(renderer.element.classList.contains("vm-diagram")).toBe(true);

    await renderer.render(block("mermaid", mermaidText));
    expect(renderer.element.querySelector("svg[data-pele]")).not.toBeNull();

    releases[0]();
    await first;

    expect(renderer.element.querySelector("svg[data-pele]")).not.toBeNull();
    expect(renderer.element.querySelector("figure")).toBeNull();
    expect(renderer.element.classList.contains("vm-diagram")).toBe(false);
  });

  it("puts the diagram in once the render is still wanted", async () => {
    const releases = deferredRenderer();
    const renderer = new MermaidRenderer(editor);
    const pendingRender = renderer.render(block("flow", "x"));
    releases[0]();
    await pendingRender;
    expect(renderer.element.querySelector("figure.vm-flow")).not.toBeNull();
  });
});
