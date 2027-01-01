/**
 * Draws the ```svg block. The markup is author input shown to every reader, so
 * the parsed nodes are never put into the document: only allowed elements,
 * attributes and values are copied into newly created elements.
 */
import { checkGeometry, wrapScrollable } from "./drawing";
import { LIMITS } from "./spec";
import { addTips } from "./svgTip";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Colors a drawing may use through var(), defined in vm-editor.css. */
export const SVG_COLOR_TOKENS = [
  "--text",
  "--text-soft",
  "--divider",
  "--bg",
  "--callout-gray",
  "--callout-blue",
  "--callout-green",
  "--callout-yellow",
  "--callout-red",
  "--table-header",
  "--table-border",
  "--c-gray",
  "--c-blue",
  "--c-red",
  "--c-orange",
  "--c-green",
  "--c-purple",
];

const ELEMENTS = new Set([
  "svg",
  "g",
  "defs",
  "marker",
  "title",
  "desc",
  "text",
  "tspan",
  "rect",
  "circle",
  "ellipse",
  "line",
  "path",
  "polyline",
  "polygon",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
]);

/** Elements whose text content is kept. */
const TEXT_ELEMENTS = new Set(["text", "tspan", "title", "desc"]);

const ATTRIBUTES = new Set(
  [
    // geometry
    "x y x1 y1 x2 y2 cx cy r rx ry d points width height dx dy rotate",
    "transform viewBox preserveAspectRatio textLength lengthAdjust",
    // text
    "text-anchor dominant-baseline alignment-baseline baseline-shift",
    "font-family font-size font-weight font-style letter-spacing word-spacing",
    "text-decoration",
    // presentation
    "fill stroke stroke-width stroke-dasharray stroke-dashoffset",
    "stroke-linecap stroke-linejoin stroke-miterlimit fill-opacity",
    "stroke-opacity opacity fill-rule clip-rule color paint-order",
    "vector-effect shape-rendering text-rendering visibility",
    // markers, gradients, clipping
    "marker-start marker-mid marker-end refX refY markerWidth markerHeight",
    "markerUnits orient offset stop-color stop-opacity gradientUnits",
    "gradientTransform spreadMethod fx fy fr clip-path clipPathUnits",
    // names
    "id role aria-label aria-hidden",
  ]
    .join(" ")
    .split(" ")
);

const PAINT_ATTRIBUTES = new Set(["fill", "stroke", "stop-color", "color"]);
const MARKER_ATTRIBUTES = new Set(["marker-start", "marker-mid", "marker-end"]);

/** Elements a marker or clip path may hold: each use draws all of them again. */
const MAX_REPEATED_ELEMENTS = 20;
/** Elements that markers and clip paths may draw again, over one drawing. */
const MAX_REDRAWN_ELEMENTS = 4000;
const MAX_DEPTH = 32;
const MAX_VIEWBOX_SIZE = 1e5;

const REFERENCE = /^url\(\s*#([\p{L}\p{N}_.:-]+)\s*\)$/u;
const ID = /^[\p{L}\p{N}_.:-]+$/u;
const COLOR =
  /^(?:[a-zA-Z]+|#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|(?:rgb|hsl)a?\([0-9a-z.,%+\-/\s]*\))$/;
const TOKEN = /^var\(\s*(--[a-z-]+)\s*\)$/;
const FONT_FAMILY = /^[\p{L}\p{N} ,'"_-]*$/u;
const FORBIDDEN_IN_VALUE = /url\(|var\(|\\/i;
const DECLARATION = /^\uFEFF?\s*<\?xml\s[^<>]*?\?>/;
const DASH = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?(?:px)?$/;
const PATH_NUMBER = /[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/g;
const PATH_COMMAND = /[mzlhvcsqta]/gi;
/** Path data cut before every command letter. */
const PATH_SEGMENT = /(?=[mzlhvcsqta])/i;
/** Shapes that may draw markers. */
const SHAPES = new Set([
  "path",
  "line",
  "polyline",
  "polygon",
  "rect",
  "circle",
  "ellipse",
]);
/** More vertices than a rect, circle, ellipse or line has. */
const BASIC_SHAPE_VERTICES = 10;
const PIXELS = /^\s*(\d+(?:\.\d+)?|\.\d+)(?:px)?\s*$/;

/** A url(#id) attribute waiting for every id of the drawing to be known. */
interface Reference {
  element: Element;
  name: string;
  id: string;
}

interface Build {
  prefix: string;
  /** Element name by the id the author wrote. */
  ids: Map<string, string>;
  references: Reference[];
}

interface Context {
  depth: number;
  inMarker: boolean;
  inClipPath: boolean;
  /** An ancestor sets a marker, which a <marker> below would inherit. */
  markerSet: boolean;
}

let renderCount = 0;

function fail(message: string): never {
  throw new Error(`svg: ${message}`);
}

function parse(text: string): Element {
  if (text.length > LIMITS.specChars) {
    fail("drawing is too large");
  }
  const source = text.replace(DECLARATION, "").trim();
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) {
    fail("DOCTYPE and ENTITY are not allowed");
  }
  if (source.includes("<?")) {
    fail("processing instructions are not allowed");
  }
  const parsed = new DOMParser().parseFromString(source, "image/svg+xml");
  if (parsed.getElementsByTagName("parsererror").length) {
    fail("the markup is not well-formed XML");
  }
  const root = parsed.documentElement;
  if (root.localName !== "svg") {
    fail("the root element must be <svg>");
  }
  return root;
}

/** A list of lengths that does not cut a line into endless short dashes. */
function isDashArray(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === "none") {
    return true;
  }
  const items = trimmed.split(/[\s,]+/);
  if (!items.every((item) => DASH.test(item))) {
    return false;
  }
  const sum = items.reduce((total, item) => total + parseFloat(item), 0);
  // All zero draws a solid line. 0.3 + 0.6 + 0.1 adds up to just below 1.
  return Number.isFinite(sum) && (sum === 0 || sum >= 1 - 1e-9);
}

/** Returns the value to set, noting a url(#id) reference to resolve later. */
function checkValue(
  build: Build,
  element: Element,
  name: string,
  value: string
): string {
  const isPaint = PAINT_ATTRIBUTES.has(name);
  const isLink = MARKER_ATTRIBUTES.has(name) || name === "clip-path";
  const refused = () => fail(`value of attribute "${name}" is not allowed`);

  if (isPaint || isLink) {
    const trimmed = value.trim();
    const reference = REFERENCE.exec(trimmed);
    if (reference) {
      build.references.push({ element, name, id: reference[1] });
      return trimmed;
    }
    if (isLink) {
      return trimmed === "none" ? trimmed : refused();
    }
    const token = TOKEN.exec(trimmed);
    if (token) {
      return SVG_COLOR_TOKENS.includes(token[1]) ? trimmed : refused();
    }
    return COLOR.test(trimmed) ? trimmed : refused();
  }
  if (name !== "aria-label" && FORBIDDEN_IN_VALUE.test(value)) {
    refused();
  }
  if (name === "font-family" && !FONT_FAMILY.test(value)) {
    refused();
  }
  if (name === "stroke-dasharray" && !isDashArray(value)) {
    refused();
  }
  return value;
}

/** Copies the allowed attributes of `source` onto `target`. */
function copyAttributes(build: Build, source: Element, target: Element) {
  const name = source.localName;
  for (const attribute of Array.from(source.attributes)) {
    const key = attribute.name;
    if (
      key === "xmlns" ||
      key.startsWith("xmlns:") ||
      key === "version" ||
      key === "xml:space" ||
      key === "class" ||
      key.startsWith("data-")
    ) {
      continue;
    }
    if (attribute.namespaceURI !== null || !ATTRIBUTES.has(key)) {
      fail(`attribute "${key}" is not allowed`);
    }
    if (name === "svg") {
      // The size comes from the viewBox. A transform on the outer element
      // would move the drawing over the rest of the page.
      if (key === "width" || key === "height" || key === "viewBox") {
        continue;
      }
      if (key === "transform") {
        fail('attribute "transform" is not allowed on <svg>');
      }
    }
    if (key === "id") {
      const id = attribute.value;
      if (!ID.test(id)) {
        fail('value of attribute "id" is not allowed');
      }
      if (build.ids.has(id)) {
        fail(`duplicate id "${id}"`);
      }
      build.ids.set(id, name);
      target.setAttribute("id", build.prefix + id);
      continue;
    }
    target.setAttribute(key, checkValue(build, target, key, attribute.value));
  }
}

/** Creates a new element from a parsed one, and so on down its children. */
function copyElement(
  build: Build,
  source: Element,
  context: Context
): SVGElement {
  const name = source.localName;
  if (source.namespaceURI !== null && source.namespaceURI !== SVG_NS) {
    fail(`element <${name}> is not in the SVG namespace`);
  }
  if (!ELEMENTS.has(name) || (name === "svg" && context.depth > 0)) {
    fail(`element <${name}> is not allowed`);
  }
  if (context.depth > MAX_DEPTH) {
    fail("elements are nested too deeply");
  }
  const inMarker = context.inMarker || name === "marker";
  const inClipPath = context.inClipPath || name === "clipPath";
  const setsMarker = Array.from(MARKER_ATTRIBUTES).some(
    (key) => (source.getAttribute(key)?.trim() ?? "none") !== "none"
  );
  // A marker that draws markers multiplies the drawing without bound, whether
  // it says so itself or inherits it from where it is written.
  if (
    (inMarker &&
      Array.from(MARKER_ATTRIBUTES).some((key) => source.hasAttribute(key))) ||
    (name === "marker" && context.markerSet)
  ) {
    fail("a marker must not use markers, also not an inherited one");
  }
  if (inClipPath && source.hasAttribute("clip-path")) {
    fail("a clipPath must not use clip-path");
  }
  if (
    (name === "marker" || name === "clipPath") &&
    source.getElementsByTagName("*").length > MAX_REPEATED_ELEMENTS
  ) {
    fail(`<${name}> has more than ${MAX_REPEATED_ELEMENTS} elements`);
  }

  const target = document.createElementNS(SVG_NS, name);
  copyAttributes(build, source, target);

  for (const child of Array.from(source.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      target.append(
        copyElement(build, child as Element, {
          depth: context.depth + 1,
          inMarker,
          inClipPath,
          markerSet: context.markerSet || setsMarker,
        })
      );
    } else if (
      child.nodeType === Node.TEXT_NODE ||
      child.nodeType === Node.CDATA_SECTION_NODE
    ) {
      const content = child.nodeValue ?? "";
      if (TEXT_ELEMENTS.has(name)) {
        target.append(document.createTextNode(content));
      } else if (content.trim()) {
        fail(`text is not allowed inside <${name}>`);
      }
    }
  }
  return target;
}

/** Points every url(#id) at the prefixed id, if it names the right element. */
function resolveReferences(build: Build) {
  for (const { element, name, id } of build.references) {
    const found = build.ids.get(id);
    if (found === undefined) {
      fail(`attribute "${name}" refers to a missing id "${id}"`);
    }
    const fits = MARKER_ATTRIBUTES.has(name)
      ? found === "marker"
      : name === "clip-path"
        ? found === "clipPath"
        : found === "linearGradient" || found === "radialGradient";
    if (!fits) {
      fail(`attribute "${name}" cannot refer to <${found}> "${id}"`);
    }
    element.setAttribute(name, `url(#${build.prefix}${id})`);
  }
}

/** At least as many vertices as the shape has. */
function vertexBound(shape: Element): number {
  switch (shape.localName) {
    case "path": {
      let count = 0;
      for (const segment of (shape.getAttribute("d") ?? "").split(
        PATH_SEGMENT
      )) {
        count += segment.match(PATH_COMMAND)?.length ?? 0;
        // Arc flags may be written together, as in "0 011 1": count digits.
        count +=
          segment.match(/^a/i) !== null
            ? (segment.match(/\d/g)?.length ?? 0)
            : (segment.match(PATH_NUMBER)?.length ?? 0);
      }
      return count;
    }
    case "polyline":
    case "polygon":
      return shape.getAttribute("points")?.match(PATH_NUMBER)?.length ?? 0;
    default:
      return BASIC_SHAPE_VERTICES;
  }
}

/**
 * Counts the elements the browser draws again through references: every marker
 * instance draws the marker, and every use of a clipPath draws its content.
 * Markers are inherited, so a group can put them on all of its shapes.
 */
function checkRedrawCost(svg: Element) {
  const byId = new Map(
    Array.from(svg.querySelectorAll("[id]"), (n) => [n.id, n])
  );
  const target = (element: Element, value: string | null) => {
    const id = REFERENCE.exec(value ?? "")?.[1];
    return id === undefined ? undefined : byId.get(id);
  };
  const size = (element: Element) =>
    1 + element.getElementsByTagName("*").length;
  const clipCost = (element: Element) => {
    const clip = target(element, element.getAttribute("clip-path"));
    return clip ? size(clip) : 0;
  };
  const markerCosts = new Map<Element, number>();
  const markerCost = (marker: Element) => {
    let cost = markerCosts.get(marker);
    if (cost === undefined) {
      cost = [marker, ...Array.from(marker.querySelectorAll("*"))].reduce(
        (total, n) => total + clipCost(n),
        size(marker)
      );
      markerCosts.set(marker, cost);
    }
    return cost;
  };

  let total = 0;
  const visit = (element: Element, inherited: (Element | undefined)[]) => {
    // A marker is counted where it is used.
    if (element.localName === "marker") {
      return;
    }
    const markers = Array.from(MARKER_ATTRIBUTES, (name, i) =>
      element.hasAttribute(name)
        ? target(element, element.getAttribute(name))
        : inherited[i]
    );
    total += clipCost(element);
    if (SHAPES.has(element.localName)) {
      const [start, mid, end] = markers;
      total +=
        (start ? markerCost(start) : 0) +
        (mid ? markerCost(mid) * vertexBound(element) : 0) +
        (end ? markerCost(end) : 0);
    }
    if (total > MAX_REDRAWN_ELEMENTS) {
      fail("markers and clip paths draw too much");
    }
    for (const child of Array.from(element.children)) {
      visit(child, markers);
    }
  };
  visit(svg, []);
}

/** The viewBox of the root, or one made from a numeric width and height. */
function viewBoxOf(root: Element): number[] {
  const attribute = root.getAttribute("viewBox");
  let box: number[];
  if (attribute !== null) {
    box = attribute
      .trim()
      .split(/[\s,]+/)
      .map(Number);
  } else {
    const [width, height] = ["width", "height"].map((key) =>
      Number(PIXELS.exec(root.getAttribute(key) ?? "")?.[1])
    );
    box = [0, 0, width, height];
  }
  if (
    box.length !== 4 ||
    !box.every((n) => Number.isFinite(n)) ||
    !box.slice(2).every((n) => n > 0 && n <= MAX_VIEWBOX_SIZE)
  ) {
    fail(
      `a viewBox, or a numeric width and height, up to ${MAX_VIEWBOX_SIZE} is required`
    );
  }
  return box;
}

/**
 * Validates SVG markup and draws a copy of what is allowed.
 *
 * @param text the SVG markup, with or without xmlns.
 * @returns a detached figure holding the drawing.
 * @throws if the markup is not well-formed or uses anything not allowed.
 */
export function renderSvg(text: string): HTMLElement {
  const root = parse(text);
  // Ids are unique per drawing: several drawings in one page reuse names.
  const build: Build = {
    prefix: `vm-svg-${++renderCount}-`,
    ids: new Map(),
    references: [],
  };
  const svg = copyElement(build, root, {
    depth: 0,
    inMarker: false,
    inClipPath: false,
    markerSet: false,
  });
  resolveReferences(build);
  checkRedrawCost(svg);

  const box = viewBoxOf(root);
  svg.setAttribute("viewBox", box.join(" "));
  if (!svg.hasAttribute("role")) {
    svg.setAttribute("role", "img");
  }
  svg.style.maxWidth = `${box[2]}px`;

  const figure = document.createElement("figure");
  figure.className = "vm-svg";
  figure.append(svg);
  checkGeometry("svg", svg);

  const title = Array.from(svg.children).find((n) => n.localName === "title");
  const label = Array.from(
    (svg.getAttribute("aria-label")?.trim() || title?.textContent?.trim()) ?? ""
  )
    .slice(0, 80)
    .join("");
  wrapScrollable(svg, label || "svg diagram");
  addTips(figure);
  return figure;
}
