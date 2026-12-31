/** Checks and wrappers shared by the drawings that hold an <svg>. */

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
export function wrapScrollable(svg: SVGElement, label: string) {
  const viewBoxWidth = Number(
    svg.getAttribute("viewBox")?.trim().split(/\s+/)[2]
  );
  const scroll = document.createElement("div");
  scroll.className = "vm-scroll";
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
