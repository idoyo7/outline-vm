/**
 * Validation of VM diagram specs. Ported from diagram-render `src/spec.js`
 * (LIMITS, walk, checkShape) so that a spec cannot hang the tab or inject CSS
 * through the class and style attributes the engine builds from it.
 */
import type { VmDiagramLanguage } from "@shared/editor/lib/vmDiagram";

export const LIMITS = {
  /** Spec source size, in characters. */
  specChars: 64 * 1024,
  /** Length of any array: nodes, edges, lanes, steps, tiles... */
  items: 200,
  /** Length of any string. */
  str: 600,
  /** Object nesting depth. */
  depth: 8,
  /** Keys in one object. */
  keys: 64,
};

const TONES = ["good", "warn", "bad", "info"];

/** Values the engine puts into class names and style attributes. */
const IDENTIFIER = /^[A-Za-z0-9_-]{1,32}$/;
const IDENTIFIER_KEYS = ["kind", "layer", "tone", "style", "speed"];
const EDGE_WIDTHS = [1, 2, 3];

/** Grid positions the engine uses as array indexes: integers in 0..items. */
const INDEX_KEYS = ["row", "col"];
/** Numbers the engine uses for geometry: finite and bounded. */
const NUMBER_KEYS = ["pad", "w", "start", "end", "at", "max"];
const NUMBER_BOUND = 1e6;
const FONT_RANGE = [0.5, 3];
/** Text the engine wraps character by character: strings only. */
const TEXT_KEYS = ["label", "sub"];

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

function need(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function checkNumber(key: string, item: unknown) {
  if (INDEX_KEYS.includes(key)) {
    need(
      typeof item === "number" &&
        Number.isInteger(item) &&
        item >= 0 &&
        item <= LIMITS.items,
      `spec: "${key}" must be an integer between 0 and ${LIMITS.items}`,
    );
  } else if (NUMBER_KEYS.includes(key)) {
    need(
      typeof item === "number" &&
        Number.isFinite(item) &&
        Math.abs(item) <= NUMBER_BOUND,
      `spec: "${key}" must be a number within ±${NUMBER_BOUND}`,
    );
  } else if (key === "font") {
    need(
      typeof item === "number" &&
        item >= FONT_RANGE[0] &&
        item <= FONT_RANGE[1],
      `spec: "font" must be a number between ${FONT_RANGE.join(" and ")}`,
    );
  } else if (TEXT_KEYS.includes(key)) {
    need(typeof item === "string", `spec: "${key}" must be a string`);
  }
}

function walk(value: unknown, depth = 0) {
  need(depth <= LIMITS.depth, "spec nests too deeply");
  if (typeof value === "string") {
    need(value.length <= LIMITS.str, "spec string is too long");
  } else if (Array.isArray(value)) {
    need(value.length <= LIMITS.items, "spec array is too long");
    value.forEach((item) => walk(item, depth + 1));
  } else if (isObj(value)) {
    const keys = Object.keys(value);
    need(keys.length <= LIMITS.keys, "spec has too many keys");
    need(!keys.includes("__proto__"), "spec has a forbidden key");
    for (const key of keys) {
      const item = value[key];
      if (IDENTIFIER_KEYS.includes(key) && item !== undefined) {
        need(
          typeof item === "string" && IDENTIFIER.test(item),
          `spec: "${key}" must be a short identifier`,
        );
      }
      if (item !== undefined) {
        checkNumber(key, item);
      }
      walk(item, depth + 1);
    }
  }
}

function checkShape(
  language: VmDiagramLanguage,
  spec: Record<string, unknown>,
) {
  switch (language) {
    case "flow": {
      const { nodes, edges } = spec;
      need(
        Array.isArray(nodes) && nodes.length > 0,
        "flow: nodes array is required",
      );
      if (edges !== undefined) {
        need(Array.isArray(edges), "flow: edges must be an array");
        edges.forEach((edge) =>
          need(
            !isObj(edge) ||
              edge.w === undefined ||
              EDGE_WIDTHS.includes(edge.w as number),
            `flow: edge w must be one of ${EDGE_WIDTHS.join(", ")}`,
          ),
        );
      }
      break;
    }
    case "seq":
      need(
        Array.isArray(spec.participants) && Array.isArray(spec.steps),
        "seq: participants and steps are required",
      );
      break;
    case "lane":
      need(
        isObj(spec.axis) && Array.isArray(spec.lanes),
        "lane: axis and lanes are required",
      );
      if (spec.axis.cols !== undefined) {
        need(
          Array.isArray(spec.axis.cols) &&
            spec.axis.cols.every((c) => typeof c === "string"),
          "lane: axis cols must be strings",
        );
      }
      break;
    case "kpis": {
      const { items } = spec;
      need(
        Array.isArray(items) && items.length > 0,
        "kpis: items array is required",
      );
      items.forEach((item) =>
        need(
          isObj(item) &&
            typeof item.label === "string" &&
            typeof item.value === "string",
          "kpis: each item needs a string label and value",
        ),
      );
      break;
    }
    case "badge": {
      const { items } = spec;
      need(
        Array.isArray(items) && items.length > 0,
        "badge: items array is required",
      );
      items.forEach((item) =>
        need(
          isObj(item) && typeof item.text === "string",
          "badge: each item needs a text",
        ),
      );
      break;
    }
    case "bar": {
      const { rows } = spec;
      need(
        Array.isArray(rows) && rows.length > 0,
        "bar: rows array is required",
      );
      rows.forEach((row) =>
        need(
          isObj(row) &&
            typeof row.label === "string" &&
            Number.isFinite(+(row.a as number)) &&
            (row.b === undefined || Number.isFinite(+(row.b as number))),
          "bar: each row needs a label and numeric a and b",
        ),
      );
      break;
    }
  }

  if (language === "kpis" || language === "badge") {
    for (const item of spec.items as Record<string, unknown>[]) {
      need(
        item.tone === undefined || TONES.includes(item.tone as string),
        `tone must be one of ${TONES.join(", ")}`,
      );
    }
  }
}

/**
 * Parses and validates a spec.
 *
 * @param language the diagram language.
 * @param text the JSON source of the spec.
 * @returns the validated spec.
 * @throws if the text is not JSON or the spec is invalid or too large.
 */
export function parseSpec(
  language: VmDiagramLanguage,
  text: string,
): Record<string, unknown> {
  need(text.length <= LIMITS.specChars, "spec is too large");
  let spec: unknown;
  try {
    spec = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid JSON: ${(error as Error).message}`);
  }
  need(isObj(spec), "spec must be a JSON object");
  walk(spec);
  checkShape(language, spec);
  return spec;
}
