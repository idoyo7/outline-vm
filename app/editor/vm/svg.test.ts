import { readFileSync } from "node:fs";
import path from "node:path";
import type { Node } from "prosemirror-model";
import { MermaidRenderer } from "@shared/editor/extensions/Mermaid";
import { setVmRenderer } from "@shared/editor/lib/vmDiagram";
import { breakpoints } from "@shared/styles/breakpoint";
import { buildPitchBlackTheme } from "@shared/styles/theme";
import type { Editor } from "~/editor";
import { renderVmDiagram } from "./render";
import { LIMITS } from "./spec";
import { SVG_COLOR_TOKENS, renderSvg } from "./svg";

vi.mock("i18next", () => ({ t: (key: string) => key }));

const wrap = (body: string, attributes = 'viewBox="0 0 100 50"') =>
  `<svg ${attributes}>${body}</svg>`;

const svgOf = (text: string) =>
  renderSvg(text).querySelector("svg") as SVGSVGElement;

const marker = (id: string, attributes = "", body = '<path d="M0 0L8 4z"/>') =>
  `<marker id="${id}" viewBox="0 0 8 8" refX="1" refY="4" orient="auto" ${attributes}>${body}</marker>`;

describe("renderSvg", () => {
  const sample = wrap(
    `<title>Sample</title><defs>${marker("m")}<linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient><clipPath id="c"><rect width="10" height="10"/></clipPath></defs>
    <!-- a comment -->
    <g clip-path="url(#c)"><rect x="0.5" y="0.5" width="40" height="20" rx="3" fill="url(#g)" stroke="var(--table-border)"/></g>
    <path d="M1 1H20" stroke="currentColor" stroke-dasharray="4 4" marker-end="url(#m)"/>
    <text x="1" y="10" font-size="12" text-anchor="middle" fill="var( --text-soft )">box <tspan font-weight="600">A &amp; B</tspan></text>`
  );

  it("copies the allowed drawing into new SVG elements", () => {
    const figure = renderSvg(sample);
    expect(figure.tagName).toBe("FIGURE");
    expect(figure.className).toBe("vm-svg");
    const scroll = figure.firstElementChild as HTMLElement;
    expect(scroll.className).toBe("vm-scroll");
    expect(scroll.getAttribute("aria-label")).toBe("Sample");
    const svg = scroll.firstElementChild as SVGSVGElement;
    expect(svg.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.style.maxWidth).toBe("100px");
    expect(svg.querySelector("text")?.textContent).toBe("box A & B");
    expect(svg.querySelectorAll("rect")).toHaveLength(2);
    expect(figure.innerHTML).not.toContain("a comment");
  });

  it("accepts markup with and without xmlns, and an XML declaration", () => {
    const body = '<rect width="1" height="1"/>';
    for (const text of [
      wrap(body),
      `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" xml:space="preserve" class="a" data-x="1" viewBox="0 0 10 10">${body}</svg>`,
    ]) {
      const svg = svgOf(text);
      expect(svg.querySelector("rect")?.namespaceURI).toBe(
        "http://www.w3.org/2000/svg"
      );
      expect(svg.hasAttribute("class")).toBe(false);
      expect(svg.hasAttribute("data-x")).toBe(false);
      expect(svg.hasAttribute("version")).toBe(false);
    }
  });

  it("gives every render its own ids and points references at them", () => {
    const [a, b] = [svgOf(sample), svgOf(sample)];
    const id = (svg: Element, tag: string) =>
      svg.querySelector(tag)?.getAttribute("id") as string;
    for (const tag of ["marker", "linearGradient", "clipPath"]) {
      expect(id(a, tag)).not.toBe(id(b, tag));
    }
    for (const svg of [a, b]) {
      expect(
        svg.querySelector("path[marker-end]")?.getAttribute("marker-end")
      ).toBe(`url(#${id(svg, "marker")})`);
      expect(svg.querySelector("rect[rx]")?.getAttribute("fill")).toBe(
        `url(#${id(svg, "linearGradient")})`
      );
      expect(svg.querySelector("g")?.getAttribute("clip-path")).toBe(
        `url(#${id(svg, "clipPath")})`
      );
    }
  });

  it.each([
    "none",
    "currentColor",
    "transparent",
    "rebeccapurple",
    "#abc",
    "#aabbccdd",
    "rgb(1, 2, 3)",
    "rgba(1,2,3,.5)",
    "hsl(120deg 50% 50% / 0.5)",
    ...SVG_COLOR_TOKENS.map((token) => `var(${token})`),
  ])("accepts the color %s", (color) => {
    const svg = svgOf(wrap(`<rect width="1" height="1" fill="${color}"/>`));
    expect(svg.querySelector("rect")?.getAttribute("fill")).toBe(color);
  });

  it("derives the viewBox from width and height, and normalizes commas", () => {
    const derived = svgOf(wrap("", 'width="120px" height="40"'));
    expect(derived.getAttribute("viewBox")).toBe("0 0 120 40");
    expect(derived.hasAttribute("width")).toBe(false);
    expect(derived.hasAttribute("height")).toBe(false);
    expect(derived.style.maxWidth).toBe("120px");
    expect(
      svgOf(wrap("", 'viewBox=" 0,0, 30 ,20 " width="999"')).getAttribute(
        "viewBox"
      )
    ).toBe("0 0 30 20");
  });

  it.each([
    "",
    'width="100%" height="10"',
    'width="10"',
    'viewBox="0 0 0 10"',
    'viewBox="0 0 10"',
    'viewBox="0 0 100001 10"',
    'viewBox="0 0 NaN 10"',
  ])("refuses the size %s", (attributes) => {
    expect(() => renderSvg(wrap("", attributes))).toThrow(/viewBox/);
  });

  it("labels the scroller by aria-label first, then a default", () => {
    const label = "😀".repeat(100);
    const scroll = renderSvg(
      wrap("<title>t</title>", `viewBox="0 0 1 1" aria-label="${label}"`)
    ).firstElementChild;
    expect(scroll?.getAttribute("aria-label")).toBe("😀".repeat(80));
    expect(
      renderSvg(wrap("")).firstElementChild?.getAttribute("aria-label")
    ).toBe("svg diagram");
  });

  it("keeps aria-label text that looks like CSS", () => {
    const svg = svgOf(
      wrap("", 'viewBox="0 0 1 1" aria-label="url(x) \\ var("')
    );
    expect(svg.getAttribute("aria-label")).toBe("url(x) \\ var(");
  });

  it.each([
    "script",
    "style",
    "foreignObject",
    "image",
    "a",
    "use",
    "animate",
    "animateTransform",
    "set",
    "filter",
    "mask",
    "pattern",
    "svg",
    "iframe",
  ])("refuses the element <%s>", (name) => {
    expect(() => renderSvg(wrap(`<g><${name}/></g>`))).toThrow(
      `<${name}> is not allowed`
    );
  });

  it.each([
    ["onload", 'onload="alert(1)"'],
    ["onclick", 'onclick="alert(1)"'],
    ["style", 'style="fill:red"'],
    ["href", 'href="https://example.com/x"'],
    [
      "xlink:href",
      'xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#a"',
    ],
    ["filter", 'filter="url(#f)"'],
    ["mask", 'mask="url(#f)"'],
    ["cursor", 'cursor="pointer"'],
    ["overflow", 'overflow="visible"'],
    ["xml:base", 'xml:base="https://example.com/"'],
  ])("refuses the attribute %s", (name, attribute) => {
    expect(() => renderSvg(wrap(`<rect ${attribute}/>`))).toThrow(
      `attribute "${name}" is not allowed`
    );
  });

  it("refuses handlers and transforms on the root", () => {
    expect(() =>
      renderSvg(wrap("", 'viewBox="0 0 1 1" onload="alert(1)"'))
    ).toThrow(/onload/);
    expect(() =>
      renderSvg(wrap("", 'viewBox="0 0 1 1" transform="scale(99)"'))
    ).toThrow(/transform/);
  });

  it.each([
    'fill="url(https://example.com/a.svg#x)"',
    'fill="url(//example.com/a)"',
    'fill="URL(https://example.com/a)"',
    'fill="url(#a) red"',
    "fill=\"url('#a')\"",
    'fill="u\\72l(https://example.com/a)"',
    'fill="javascript:alert(1)"',
    'fill="var(--unknown)"',
    'fill="var(--text, url(https://example.com/a))"',
    'fill="image-set(&quot;https://example.com/a&quot; 1x)"',
    'stroke="rgb(url(x))"',
    'marker-end="url(https://example.com/a#m)"',
    'marker-end="inherit"',
    'clip-path="circle(50%)"',
    'stroke-width="var(--x)"',
    'transform="url(https://example.com/a)"',
    'cx="1\\"',
    'font-family="a; background: url(x)"',
    'font-family="a(b)"',
  ])("refuses the value %s", (attribute) => {
    expect(() => renderSvg(wrap(`<rect ${attribute}/>`))).toThrow(
      /value of attribute/
    );
  });

  it.each([
    [
      "DOCTYPE and ENTITY",
      `<!DOCTYPE svg [<!ENTITY x "y">]>${wrap("<text>&x;</text>")}`,
    ],
    ["DOCTYPE and ENTITY", `<!doctype svg>${wrap("")}`],
    [
      "processing instructions",
      `<?xml-stylesheet href="https://example.com/a.css"?>${wrap("")}`,
    ],
    ["processing instructions", wrap('<?xml version="1.0"?>')],
    ["not well-formed", "<svg viewBox='0 0 1 1'><rect></svg>"],
    ["not well-formed", wrap("<text>&nbsp;</text>")],
    ["not well-formed", `${wrap("")}${wrap("")}`],
    ["not well-formed", "plain text"],
    ["root element", "<div></div>"],
    [
      "SVG namespace",
      '<svg xmlns="http://www.w3.org/1999/xhtml" viewBox="0 0 1 1"/>',
    ],
    [
      "SVG namespace",
      wrap('<g xmlns="http://www.w3.org/1999/xhtml"><title>t</title></g>'),
    ],
    ["text is not allowed", wrap("<g>loose</g>")],
    ["text is not allowed", wrap("<rect><![CDATA[x]]></rect>")],
    ["too large", wrap(" ".repeat(LIMITS.specChars))],
    ["nested too deeply", wrap("<g>".repeat(40) + "</g>".repeat(40))],
    ["draws too much", wrap("<g/>".repeat(4001))],
    ["invalid size", wrap('<rect width="-1" height="1"/>')],
  ])("refuses: %s", (message, text) => {
    expect(() => renderSvg(text)).toThrow(message);
  });

  it.each([
    ["marker using a marker", marker("a", 'marker-end="url(#a)"')],
    [
      "shape in a marker using a marker",
      marker("a", "", '<path marker-mid="url(#a)"/>'),
    ],
    [
      "marker inheriting from its parent",
      `${marker("b")}<g marker-end="url(#b)"><defs>${marker("a")}</defs></g>`,
    ],
  ])("refuses a %s", (_name, body) => {
    expect(() => renderSvg(wrap(body))).toThrow(/must not use markers/);
  });

  it("refuses clip-path inside a clipPath", () => {
    for (const body of [
      '<clipPath id="c" clip-path="url(#c)"/>',
      '<clipPath id="c"><rect clip-path="url(#c)"/></clipPath>',
    ]) {
      expect(() => renderSvg(wrap(body))).toThrow(/clip-path/);
    }
  });

  it("limits what a marker or clipPath repeats", () => {
    const shapes = (n: number) => "<path/>".repeat(n);
    expect(() => renderSvg(wrap(marker("a", "", shapes(20))))).not.toThrow();
    expect(() => renderSvg(wrap(marker("a", "", shapes(21))))).toThrow(
      /more than 20/
    );
    expect(() =>
      renderSvg(wrap(`<clipPath id="c">${shapes(21)}</clipPath>`))
    ).toThrow(/more than 20/);
  });

  it.each([
    ["missing id", '<path marker-end="url(#none)"/>'],
    ["missing id", '<rect fill="url(#none)"/>'],
    ["duplicate id", '<g id="a"/><g id="a"/>'],
    ["cannot refer to", '<g id="a"/><path marker-end="url(#a)"/>'],
    ["cannot refer to", `${marker("a")}<rect fill="url(#a)"/>`],
    ["cannot refer to", '<g id="a"/><rect clip-path="url(#a)"/>'],
    ['"id" is not allowed', '<g id="a b"/>'],
  ])("refuses a bad reference: %s", (message, body) => {
    expect(() => renderSvg(wrap(body))).toThrow(message);
  });

  describe("redraw cost", () => {
    const shapes = (n: number) => "<path/>".repeat(n);
    const clip = (n: number) => `<clipPath id="c">${shapes(n)}</clipPath>`;
    const draws = (body: string) => () => renderSvg(wrap(body));
    const over = /draw too much/;
    /** A path whose vertex bound is exactly n (one command, n-1 numbers). */
    const path = (n: number, attributes: string) =>
      `<path d="M${" 1".repeat(n - 1)}" ${attributes}/>`;
    // The marker and its one child cost 2.
    const two = marker("m");

    it("counts the marker size for every vertex of marker-mid", () => {
      expect(draws(two + path(2000, 'marker-mid="url(#m)"'))).not.toThrow();
      expect(draws(two + path(2001, 'marker-mid="url(#m)"'))).toThrow(over);
    });

    it("counts start and end once per shape", () => {
      const lines = (n: number) =>
        '<line marker-start="url(#m)" marker-end="url(#m)"/>'.repeat(n);
      expect(draws(two + lines(1000))).not.toThrow();
      expect(draws(two + lines(1001))).toThrow(over);
    });

    it("counts markers inherited from groups and the root", () => {
      const body = two + `<g marker-end="url(#m)"><g>${shapes(2001)}</g></g>`;
      expect(draws(body)).toThrow(over);
      expect(() =>
        renderSvg(
          wrap(
            `<defs>${shapes(2001)}</defs>`,
            'viewBox="0 0 1 1" marker-start="url(#m)"'
          )
        )
      ).toThrow(/missing id/);
      // "none" turns the inherited marker off again.
      expect(
        draws(
          `${two}<g marker-end="url(#m)">${'<path marker-end="none"/>'.repeat(2001)}</g>`
        )
      ).not.toThrow();
    });

    it("does not undercount numbers written together", () => {
      const mid = 'marker-mid="url(#m)"';
      // "1.5.5" is two numbers, "1-2" two, "011" three arc arguments.
      for (const d of [
        `M${"1.5.5 ".repeat(1000)}`,
        `M${"1-2 ".repeat(1000)}`,
        `M0 0a${"1 1 0 011 1 ".repeat(286)}`,
      ]) {
        expect(draws(`${two}<path d="${d}" ${mid}/>`)).toThrow(over);
      }
      expect(
        draws(`${two}<polyline points="${"1-2 ".repeat(1001)}" ${mid}/>`)
      ).toThrow(over);
    });

    it("counts the clipPath for every use", () => {
      const uses = (n: number) => '<g clip-path="url(#c)"/>'.repeat(n);
      // clipPath of 19 shapes costs 20.
      expect(draws(clip(19) + uses(200))).not.toThrow();
      expect(draws(clip(19) + uses(201))).toThrow(over);
    });

    it("counts a clipPath used inside a marker for every instance", () => {
      // marker (1) + rect (1) + clipPath (20) = 22 for each instance.
      const clipped = marker("m", "", '<rect clip-path="url(#c)"/>');
      const lines = (n: number) => '<line marker-end="url(#m)"/>'.repeat(n);
      expect(draws(clip(19) + clipped + lines(181))).not.toThrow();
      expect(draws(clip(19) + clipped + lines(182))).toThrow(over);
    });
  });

  it.each([
    "none",
    "4 4",
    "4,2 1",
    "1px 0",
    ".5 .5",
    "0 0",
    "0",
    "1e1",
    "0.3 0.6 0.1",
  ])("accepts the dash array %s", (dashes) => {
    const svg = svgOf(wrap(`<path stroke-dasharray="${dashes}"/>`));
    expect(svg.querySelector("path")?.getAttribute("stroke-dasharray")).toBe(
      dashes
    );
  });

  it.each([
    "",
    "0.001",
    ".4 .4",
    "1e-9 1e-9",
    "-1 3",
    "4%",
    "1em",
    "1e999",
    "inherit",
    "calc(1px)",
  ])("refuses the dash array %s", (dashes) => {
    expect(() =>
      renderSvg(wrap(`<path stroke-dasharray="${dashes}"/>`))
    ).toThrow(/value of attribute "stroke-dasharray"/);
  });

  it("refuses pathLength, which scales dashes", () => {
    expect(() => renderSvg(wrap('<path pathLength="1e-9"/>'))).toThrow(
      'attribute "pathLength" is not allowed'
    );
  });

  it("is what renderVmDiagram draws for svg blocks", () => {
    expect(renderVmDiagram("svg", wrap("")).className).toBe("vm-svg");
  });
});

describe("svg color tokens", () => {
  const css = readFileSync(path.join(__dirname, "vm-editor.css"), "utf8");
  const defined = (selector: RegExp) => {
    const block = selector.exec(css)?.[1] ?? "";
    return Array.from(block.matchAll(/^\s*(--[a-z-]+):/gm), (m) => m[1]);
  };

  it("are the ones the stylesheet defines", () => {
    expect(defined(/^\.vm-svg \{([^}]*)\}/m).sort()).toEqual(
      [...SVG_COLOR_TOKENS].sort()
    );
    // The text colors are the same in both themes.
    expect(defined(/content="dark"\]\) \.vm-svg \{([^}]*)\}/).sort()).toEqual(
      SVG_COLOR_TOKENS.filter((t) => !t.startsWith("--c-")).sort()
    );
  });
});

describe("svg background on a narrow dark screen", () => {
  it("follows the pitch black theme of the app", () => {
    const css = readFileSync(path.join(__dirname, "vm-editor.css"), "utf8");
    const rule = new RegExp(
      `@media screen and \\(max-width: ${breakpoints.tablet}px\\) \\{\\s*` +
        `html:has\\(meta\\[name="color-scheme"\\]\\[content="dark"\\]\\) \\.vm-svg \\{\\s*--bg: (#[0-9a-f]+);`
    ).exec(css);
    expect(rule?.[1]).toBe(buildPitchBlackTheme({}).background);
  });
});

describe("svg block through MermaidRenderer", () => {
  const editor = {
    props: { theme: { fontFamily: "sans", fontFamilyMono: "mono" } },
  } as unknown as Editor;
  const block = (text: string) => ({
    node: { textContent: text, attrs: { language: "svg" } } as unknown as Node,
    pos: 0,
  });

  beforeAll(() => {
    // jsdom has no innerText; like a browser, setting it replaces the children.
    Object.defineProperty(HTMLElement.prototype, "innerText", {
      configurable: true,
      set(value: string) {
        this.textContent = value;
      },
    });
    setVmRenderer(renderVmDiagram);
  });
  afterAll(() => setVmRenderer(undefined));

  it("shows the drawing, then the error for a refused edit", async () => {
    const renderer = new MermaidRenderer(editor);
    await renderer.render(block(wrap('<rect width="1" height="1"/>')));
    expect(renderer.element.classList.contains("vm-diagram")).toBe(true);
    expect(renderer.element.querySelector("figure.vm-svg rect")).not.toBeNull();

    await renderer.render(block(wrap("<script>alert(1)</script>")));
    expect(renderer.element.classList.contains("parse-error")).toBe(true);
    expect(renderer.element.querySelector("script, svg")).toBeNull();
    expect(renderer.element.textContent).toContain("<script> is not allowed");
  });
});
