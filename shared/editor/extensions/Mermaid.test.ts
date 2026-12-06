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

  it("builds only the latest of the edits that wait for the first chunk", async () => {
    let open!: () => void;
    const chunk = new Promise<void>((resolve) => (open = resolve));
    const built: string[] = [];
    // Like app/editor/vm/index.ts: wait for the code, then ask isCurrent.
    setVmRenderer(async (language, text, isCurrent) => {
      await chunk;
      if (isCurrent && !isCurrent()) {
        return undefined;
      }
      built.push(text);
      const diagram = document.createElement("figure");
      diagram.textContent = `${language}:${text}`;
      return diagram;
    });
    const renderer = new MermaidRenderer(editor);
    const pending = ["a", "ab", "abc"].map((text) =>
      renderer.render(block("flow", text))
    );
    open();
    await Promise.all(pending);

    expect(built).toEqual(["abc"]);
    expect(renderer.element.textContent).toBe("flow:abc");
  });

  it("builds the newest request when an edit goes back to an earlier text", async () => {
    let open!: () => void;
    const chunk = new Promise<void>((resolve) => (open = resolve));
    const built: string[] = [];
    setVmRenderer(async (_language, text, isCurrent) => {
      await chunk;
      if (isCurrent && !isCurrent()) {
        return undefined;
      }
      built.push(text);
      return document.createElement("figure");
    });
    const renderer = new MermaidRenderer(editor);
    const pending = ["a", "b", "a"].map((text) =>
      renderer.render(block("flow", text))
    );
    open();
    await Promise.all(pending);

    expect(built).toEqual(["a"]);
  });

  it("draws again on the next call when the latest request got nothing", async () => {
    let calls = 0;
    setVmRenderer(async () =>
      ++calls === 1 ? undefined : document.createElement("figure")
    );
    const renderer = new MermaidRenderer(editor);
    await renderer.render(block("flow", "x"));
    expect(renderer.element.querySelector("figure")).toBeNull();
    await renderer.render(block("flow", "x"));
    expect(renderer.element.querySelector("figure")).not.toBeNull();
  });
});
