import { keymap } from "prosemirror-keymap";
import { Schema } from "prosemirror-model";
import { EditorState, Plugin } from "prosemirror-state";
import { Decoration, DecorationSet, EditorView } from "prosemirror-view";
import { LIMITS } from "./spec";
import { renderSvg } from "./svg";
import { placeTip } from "./svgTip";

const wrap = (body: string, attributes = 'viewBox="0 0 100 50"') =>
  `<svg ${attributes}>${body}</svg>`;

const boxes = wrap(
  `<title>Drawing</title>
  <g id="outer"><title>  Outer  &#10;&#10;  first line &#10;second</title>
    <rect id="plain" width="10" height="10"/>
    <g id="inner"><title>Inner</title><rect width="5" height="5"/></g>
  </g>
  <text id="word"><title>&lt;img src=x onerror=alert(1)&gt;</title>word</text>`
);

const mount = (text = boxes) => {
  const figure = renderSvg(text);
  document.body.append(figure);
  const svg = figure.querySelector("svg") as SVGSVGElement;
  const byId = (id: string) =>
    svg.querySelector(`[id$="-${id}"]`) as SVGElement;
  return {
    figure,
    svg,
    scroll: svg.parentElement as HTMLElement,
    outer: byId("outer"),
    inner: byId("inner"),
    plain: byId("plain"),
    word: byId("word"),
    tip: () => figure.querySelector<HTMLElement>(".vm-svg-tip"),
  };
};

/** jsdom has no PointerEvent. */
const pointer = (target: Element, type: string, pointerType = "mouse") => {
  const event = new MouseEvent(type, {
    bubbles: type !== "pointerleave",
    cancelable: true,
  });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  target.dispatchEvent(event);
  return event;
};

const tap = (target: SVGElement, pointerType = "touch") => {
  pointer(target, "pointerdown", pointerType);
  // A browser focuses the element between the press and the click.
  target.closest<SVGElement>("[data-vm-tip]")?.focus();
  pointer(target, "click", pointerType);
};

const escape = () =>
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("svg descriptions", () => {
  it("takes the title of shapes, groups and text", () => {
    const { svg, outer, inner, plain } = mount();
    expect(outer.getAttribute("aria-label")).toBe("Outer\nfirst line\nsecond");
    expect(outer.getAttribute("tabindex")).toBe("0");
    expect(inner.getAttribute("aria-label")).toBe("Inner");
    expect(plain.hasAttribute("tabindex")).toBe(false);
    expect(svg.querySelectorAll("title")).toHaveLength(0);
    expect(svg.getAttribute("role")).toBe("group");
    expect(svg.getAttribute("aria-label")).toBe("Drawing");
    expect(svg.parentElement?.getAttribute("aria-label")).toBe("Drawing");
  });

  it("keeps the aria-label of the author, and drops authored marks", () => {
    const { svg } = mount(
      wrap(
        '<title>t</title><rect data-vm-tip="x" width="1" height="1"/><g><title>a</title></g>',
        'viewBox="0 0 1 1" role="img" aria-label="mine"'
      )
    );
    expect(svg.getAttribute("aria-label")).toBe("mine");
    expect(svg.getAttribute("role")).toBe("group");
    expect(svg.querySelector("rect")?.hasAttribute("data-vm-tip")).toBe(false);
  });

  it.each([
    ["no title", "<g><rect/></g>"],
    ["a root title", "<title>Drawing</title><rect/>"],
    ["an empty title", "<g><title> &#10; </title><rect/></g>"],
    [
      "titles that are not drawn",
      '<defs><g><title>a</title></g><marker id="m"><path><title>b</title></path></marker></defs><clipPath id="c"><rect><title>c</title></rect></clipPath><linearGradient id="g"><g><title>d</title></g></linearGradient>',
    ],
  ])("leaves a drawing with %s as it was", (_name, body) => {
    const add = vi.spyOn(SVGElement.prototype, "addEventListener");
    const addScroll = vi.spyOn(HTMLElement.prototype, "addEventListener");
    const { svg } = mount(wrap(body));
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.querySelectorAll("[tabindex], [data-vm-tip]")).toHaveLength(0);
    expect(svg.querySelectorAll("title")).toHaveLength(
      body.split("<title>").length - 1
    );
    expect(add).not.toHaveBeenCalled();
    expect(addScroll).not.toHaveBeenCalled();
  });

  it("limits the length of a description", () => {
    const of = (length: number) =>
      wrap(`<g><title> ${"a".repeat(length)} </title></g>`);
    expect(() => renderSvg(of(LIMITS.str))).not.toThrow();
    expect(() => renderSvg(of(LIMITS.str + 1))).toThrow(/longer than 600/);
  });

  it("follows the mouse, showing the innermost description", () => {
    const { svg, outer, inner, plain, tip } = mount();
    pointer(plain, "pointerover");
    expect(tip()?.querySelector("strong")?.textContent).toBe("Outer");
    expect(
      Array.from(tip()?.querySelectorAll("div") ?? [], (n) => n.textContent)
    ).toEqual(["first line", "second"]);
    pointer(inner.querySelector("rect")!, "pointerover");
    expect(tip()?.textContent).toBe("Inner");
    expect(inner.hasAttribute("data-vm-tip-open")).toBe(true);
    expect(outer.hasAttribute("data-vm-tip-open")).toBe(false);
    pointer(svg, "pointerover");
    expect(tip()).toBeNull();
    pointer(plain, "pointerover");
    pointer(svg, "pointerleave");
    expect(tip()).toBeNull();
  });

  it("shows markup in a description as text", () => {
    const { word, tip, figure } = mount();
    pointer(word, "pointerover");
    expect(tip()?.textContent).toBe("<img src=x onerror=alert(1)>");
    expect(figure.querySelector("img")).toBeNull();
  });

  it.each(["touch", "pen"])("toggles by %s", (type) => {
    const { svg, outer, inner, tip } = mount();
    pointer(outer, "pointerover", type);
    expect(tip()).toBeNull();
    tap(outer, type);
    expect(tip()).not.toBeNull();
    pointer(svg, "pointerleave", type);
    tap(outer, type);
    expect(tip()).toBeNull();
    tap(outer, type);
    tap(inner, type);
    expect(tip()?.textContent).toBe("Inner");
    pointer(document.body, "pointerdown", type);
    expect(tip()).toBeNull();
    tap(outer, type);
    pointer(svg, "pointerdown", type);
    expect(tip()).toBeNull();
  });

  it("opens with focus and closes with blur and Escape", () => {
    const { outer, inner, tip } = mount();
    outer.focus();
    expect(tip()?.textContent).toContain("Outer");
    inner.focus();
    expect(tip()?.textContent).toBe("Inner");
    escape();
    expect(tip()).toBeNull();
    outer.focus();
    outer.blur();
    expect(tip()).toBeNull();
  });

  it("puts no focus listener on the drawing, which would focus it", () => {
    const add = vi.spyOn(SVGElement.prototype, "addEventListener");
    mount();
    expect(add.mock.calls.map(([type]) => type)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^(focus|blur)/)])
    );
  });

  it("takes events aimed at a text node", () => {
    const { word, tip } = mount();
    const text = word.firstChild as unknown as Element;
    pointer(text, "pointerover");
    expect(tip()).not.toBeNull();
    pointer(text, "pointerdown");
    expect(tip()).not.toBeNull();
    escape();
    pointer(text, "pointerdown", "touch");
    pointer(text, "click", "touch");
    expect(tip()).not.toBeNull();
  });

  it.each([
    ["the root", boxes.replace("<svg ", '<svg aria-hidden="true" ')],
    [
      "a group",
      wrap(
        '<g aria-hidden="true"><g id="outer"><title>Outer</title><rect/></g></g>'
      ),
    ],
    [
      "the element",
      wrap('<g id="outer" aria-hidden="true"><title>Outer</title></g>'),
    ],
  ])("gives no focus below aria-hidden on %s", (_name, text) => {
    const { svg, outer, tip } = mount(text);
    expect(svg.querySelectorAll("[tabindex], g[aria-label]")).toHaveLength(0);
    expect(svg.querySelectorAll('[aria-hidden="true"]').length).toBe(
      svg.getAttribute("aria-hidden") ? 0 : 1
    );
    expect(svg.getAttribute("role")).toBe("img");
    pointer(outer, "pointerover");
    expect(tip()?.textContent).toContain("Outer");
    escape();
    tap(outer);
    expect(tip()).not.toBeNull();
  });

  it("returns to the focused description when the mouse leaves", () => {
    const { svg, outer, inner, tip } = mount();
    outer.focus();
    for (const type of ["pointerleave", "pointerover"]) {
      pointer(inner, "pointerover");
      expect(tip()?.textContent).toBe("Inner");
      pointer(svg, type);
      expect(tip()?.textContent).toContain("Outer");
    }
    escape();
    pointer(inner, "pointerover");
    pointer(svg, "pointerleave");
    expect(tip()).toBeNull();
    inner.focus();
    pointer(svg, "pointerleave");
    expect(tip()?.textContent).toBe("Inner");
  });

  it("leaves Tab to the browser inside an editor that takes it", () => {
    const schema = new Schema({
      nodes: {
        doc: { content: "paragraph+" },
        paragraph: { content: "text*", toDOM: () => ["p", 0] },
        text: {},
      },
    });
    const figure = renderSvg(boxes);
    const take = () => true;
    const view = new EditorView(document.body, {
      state: EditorState.create({
        doc: schema.node("doc", null, [
          schema.node("paragraph", null, [schema.text("body")]),
        ]),
        plugins: [
          keymap({ Tab: take, "Shift-Tab": take }),
          new Plugin({
            props: {
              decorations: (state) =>
                DecorationSet.create(state.doc, [
                  Decoration.widget(state.doc.content.size, () => figure),
                ]),
            },
          }),
        ],
      }),
    });
    const press = (target: Element, init: KeyboardEventInit) => {
      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ...init,
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const inside = [
      figure.querySelector(".vm-scroll") as Element,
      ...Array.from(figure.querySelectorAll("[data-vm-tip]")),
    ];
    expect(inside.length).toBeGreaterThan(1);
    for (const target of inside) {
      expect(press(target, { key: "Tab" })).toBe(false);
      expect(press(target, { key: "Tab", shiftKey: true })).toBe(false);
    }
    const body = view.dom.querySelector("p") as Element;
    expect(press(body, { key: "Tab" })).toBe(true);
    expect(press(body, { key: "Tab", shiftKey: true })).toBe(true);
    view.destroy();
  });

  it("closes when the drawing scrolls, not for the scroll before it opened", () => {
    const { scroll, outer, tip } = mount();
    let left = 20;
    Object.defineProperty(scroll, "scrollLeft", { get: () => left });
    outer.focus();
    scroll.dispatchEvent(new Event("scroll"));
    expect(tip()).not.toBeNull();
    left = 30;
    scroll.dispatchEvent(new Event("scroll"));
    expect(tip()).toBeNull();
  });

  it("does not cancel or stop the events of the editor", () => {
    const { outer } = mount();
    const seen = vi.fn();
    document.body.addEventListener("pointerdown", seen);
    const down = pointer(outer, "pointerdown", "touch");
    const click = pointer(outer, "click", "touch");
    const key = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    outer.dispatchEvent(key);
    expect(seen).toHaveBeenCalled();
    expect([down, click, key].some((event) => event.defaultPrevented)).toBe(
      false
    );
    document.body.removeEventListener("pointerdown", seen);
  });

  it("listens on the document only while a box is open", async () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const active = () => add.mock.calls.length - remove.mock.calls.length;
    const { figure, outer, tip } = mount();
    expect(add).not.toHaveBeenCalled();
    pointer(outer, "pointerover");
    expect(active()).toBe(2);
    escape();
    expect(active()).toBe(0);

    pointer(outer, "pointerover");
    figure.remove();
    await Promise.resolve();
    expect(active()).toBe(0);
    expect(tip()).toBeNull();
    expect(outer.hasAttribute("data-vm-tip-open")).toBe(false);
    // A detached drawing opens nothing.
    pointer(outer, "pointerover");
    expect(tip()).toBeNull();
    expect(active()).toBe(0);
  });

  it("places the box from the rectangles on screen", () => {
    const rect = (x: number, y: number, width: number, height: number) =>
      new DOMRect(x, y, width, height);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        return this.className === "vm-svg-tip"
          ? rect(0, 0, 100, 40)
          : rect(10, 200, 500, 300);
      }
    );
    const { outer, tip } = mount();
    outer.getBoundingClientRect = () => rect(110, 300, 20, 20);
    pointer(outer, "pointerover");
    expect([tip()?.style.left, tip()?.style.top]).toEqual(["60px", "52px"]);
  });
});

describe("placeTip", () => {
  const tip = { width: 100, height: 40 };
  const bounds = { top: 0, bottom: 300 };
  const at = (left: number, top: number, area = bounds) =>
    placeTip({ left, top, width: 20, height: 20 }, tip, 400, area);

  it("centers above the target", () => {
    expect(at(190, 100)).toEqual({ left: 150, top: 52 });
  });

  it("stays inside the figure on both sides", () => {
    expect(at(0, 100).left).toBe(0);
    expect(at(390, 100).left).toBe(300);
    expect(
      placeTip({ left: 0, top: 100, width: 9, height: 9 }, tip, 80, bounds).left
    ).toBe(0);
  });

  it("goes below where the room above runs out", () => {
    expect(at(0, 48).top).toBe(0);
    expect(at(0, 47).top).toBe(75);
    // The figure may start inside the window: above it is still visible.
    expect(at(0, 0, { top: -48, bottom: 300 }).top).toBe(-48);
  });

  it("stays in the visible range where neither side has room", () => {
    expect(at(0, 40, { top: 0, bottom: 65 }).top).toBe(0);
    expect(at(0, 5, { top: 0, bottom: 65 }).top).toBe(25);
    // A target that covers the window.
    expect(
      placeTip({ left: 0, top: 0, width: 20, height: 800 }, tip, 400, {
        top: 56,
        bottom: 600,
      }).top
    ).toBe(56);
    // A box taller than the visible range starts at its top.
    expect(at(0, 10, { top: 0, bottom: 30 }).top).toBe(0);
  });
});
