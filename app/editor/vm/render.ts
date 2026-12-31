import type { VmDiagramLanguage } from "@shared/editor/lib/vmDiagram";
import { build as buildFlow } from "./vendor/flow";
import { build as buildLane } from "./vendor/lane";
import { build as buildSeq } from "./vendor/seq";
import { checkGeometry, wrapScrollable } from "./drawing";
import { parseSpec } from "./spec";
import { renderSvg } from "./svg";
import "./vendor/flow.css";
import "./vendor/seq.css";
import "./vendor/lane.css";
import "./vendor/vm-components.css";

export { checkGeometry };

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
 * @param text the JSON source of the spec, or the SVG markup for "svg".
 * @returns the drawn diagram.
 * @throws if the spec is invalid or does not give a valid drawing.
 */
export function renderVmDiagram(
  language: VmDiagramLanguage,
  text: string
): HTMLElement {
  // The body of an svg block is markup, not a JSON spec.
  if (language === "svg") {
    return renderSvg(text);
  }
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
