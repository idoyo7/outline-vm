import type { VmDiagramLanguage } from "@shared/editor/lib/vmDiagram";
import { build as buildFlow } from "./vendor/flow";
import { build as buildLane } from "./vendor/lane";
import { build as buildSeq } from "./vendor/seq";
import { parseSpec } from "./spec";
import "./vendor/flow.css";
import "./vendor/seq.css";
import "./vendor/lane.css";
import "./vendor/vm-components.css";

type Spec = Record<string, unknown>;

/** Builds an element whose text is set with textContent, never innerHTML. */
function h(
  tag: string,
  className: string | undefined,
  text?: string
): HTMLElement {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

const tone = (base: string, value: unknown) =>
  typeof value === "string" ? `${base} tone-${value}` : base;

const percent = (value: unknown) => Math.max(0, Math.min(100, Number(value)));

function renderKpis(spec: Spec): HTMLElement {
  const root = h("div", "vm-kpis");
  for (const item of spec.items as Record<string, string>[]) {
    const tile = h("div", tone("vm-kpi", item.tone));
    tile.append(
      h("span", "vm-kpi-l", item.label),
      h("span", "vm-kpi-v", item.value)
    );
    if (item.sub) {
      tile.append(h("span", "vm-kpi-s", String(item.sub)));
    }
    root.append(tile);
  }
  return root;
}

function renderBadges(spec: Spec): HTMLElement {
  const root = h("div", "rd-badges");
  for (const item of spec.items as Record<string, string>[]) {
    root.append(h("span", tone("vm-badge", item.tone), item.text));
  }
  return root;
}

function renderBars(spec: Spec): HTMLElement {
  const root = h("div", "rd-bars");
  for (const row of spec.rows as Record<string, unknown>[]) {
    const a = percent(row.a);
    const b = row.b === undefined ? null : percent(row.b);
    const bar = h("span", b === null ? "vm-bar" : "vm-bar split");
    const barA = h("span", "a");
    barA.style.width = `${a}%`;
    bar.append(barA);
    if (b !== null) {
      const barB = h("span", "b");
      barB.style.width = `${b}%`;
      bar.append(barB);
    }
    const text =
      typeof row.text === "string"
        ? row.text
        : b === null
          ? `${a}%`
          : `${a}% / ${b}%`;
    const line = h("div", "rd-bar-row");
    line.append(
      h("span", "rd-bar-l", String(row.label)),
      bar,
      h("span", "rd-bar-v", text)
    );
    root.append(line);
  }
  return root;
}

/** Attributes that hold numbers the engines computed. */
const GEOMETRY_ATTRIBUTES = [
  "viewBox",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "width",
  "height",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "d",
  "points",
  "transform",
];
/** NaN, Infinity or undefined at the start of a token, as in "NaNpx". */
const NOT_A_NUMBER = /(^|[^A-Za-z])-?(NaN|Infinity|undefined)/;
/** Elements an engine may draw for one block, whatever the spec says. */
const MAX_ELEMENTS = 4000;

/**
 * The engines do not guard their arithmetic. Fails if the drawing has a
 * viewBox without a positive finite size, a geometry attribute that came out
 * as NaN or Infinity, or more elements than a block may have. Attributes that
 * carry the author's text (aria-label, data-nid, class, and style, which holds
 * var(--lane-<kind>)) are not looked at. A bad size in the style attribute is
 * dropped by the CSSOM and caught by the viewBox check.
 */
export function checkGeometry(
  language: string,
  svg: SVGElement,
  maxElements = MAX_ELEMENTS
) {
  const box = (svg.getAttribute("viewBox") ?? "")
    .trim()
    .split(/\s+/)
    .map(Number);
  const valid =
    box.length === 4 &&
    box.every((n) => Number.isFinite(n)) &&
    box[2] > 0 &&
    box[3] > 0;
  const nodes = [svg, ...Array.from(svg.querySelectorAll("*"))];
  // A rect with a negative size is not drawn at all (a group with a negative pad).
  const negative = nodes.some(
    (node) =>
      node.localName === "rect" &&
      ["width", "height"].some((name) => Number(node.getAttribute(name)) < 0)
  );
  const broken = nodes.some((node) =>
    GEOMETRY_ATTRIBUTES.some((name) =>
      NOT_A_NUMBER.test(node.getAttribute(name) ?? "")
    )
  );
  if (!valid || broken || negative) {
    throw new Error(`${language}: the values give a drawing with invalid size`);
  }
  if (nodes.length > maxElements) {
    throw new Error(`${language}: spec draws too much`);
  }
}

/**
 * The engines scale the drawing down to the column (width:100%, max-width:
 * viewBox width). On a phone that shrinks a 800px drawing to about 0.36 and
 * the labels become unreadable. The svg is never narrower than this share of
 * its viewBox width on a narrow screen (vm-editor.css applies the minimum
 * only up to 600px wide); below that its container scrolls sideways instead.
 * On a desktop every drawing keeps fitting the column, as before.
 */
const MIN_SCALE = 0.85;

/** Wraps the svg in a horizontal scroller that keeps it at MIN_SCALE or more. */
function wrapScrollable(svg: SVGElement, label: string) {
  const viewBoxWidth = Number(
    svg.getAttribute("viewBox")?.trim().split(/\s+/)[2]
  );
  const scroll = h("div", "vm-scroll");
  // A scroller is only reachable by keyboard when it can take focus.
  scroll.tabIndex = 0;
  scroll.setAttribute("role", "group");
  scroll.setAttribute("aria-label", label);
  svg.replaceWith(scroll);
  scroll.append(svg);
  svg.style.setProperty(
    "--vm-min-width",
    `${Math.round(viewBoxWidth * MIN_SCALE)}px`
  );
}

/** The engines draw a <svg> into a figure, the caption follows or leads it. */
function renderEngine(
  language: "flow" | "seq" | "lane",
  spec: Spec
): HTMLElement {
  const figure = h("figure", `vm-${language}`);
  // Animation is never wanted in the editor, and a token path search can be
  // exponential in the number of edges.
  const engineSpec = { ...spec, token: undefined };
  const buildEngine = { flow: buildFlow, seq: buildSeq, lane: buildLane }[
    language
  ];
  buildEngine(figure, { spec: engineSpec });
  const svg = figure.querySelector("svg");
  if (!svg) {
    throw new Error(`${language}: the diagram could not be drawn`);
  }
  checkGeometry(language, svg);
  const caption = typeof spec.caption === "string" ? spec.caption : "";
  // Cut by code point so an emoji at the boundary is not split in half.
  const label = Array.from(caption.trim()).slice(0, 80).join("");
  wrapScrollable(svg, label || `${language} diagram`);
  if (caption.trim()) {
    figure.append(h("figcaption", `${language}-caption`, caption));
  }
  return figure;
}

/**
 * Draws a VM diagram into a new, detached element. The caller puts it into the
 * document once it knows the result is still wanted.
 *
 * @param language the diagram language.
 * @param text the JSON source of the spec.
 * @returns the drawn diagram.
 * @throws if the spec is invalid or does not give a valid drawing.
 */
export function renderVmDiagram(
  language: VmDiagramLanguage,
  text: string
): HTMLElement {
  const spec = parseSpec(language, text);
  switch (language) {
    case "kpis":
      return renderKpis(spec);
    case "badge":
      return renderBadges(spec);
    case "bar":
      return renderBars(spec);
    default:
      return renderEngine(language, spec);
  }
}
