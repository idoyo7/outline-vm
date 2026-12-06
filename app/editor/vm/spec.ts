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
  /**
   * Output units in one block: nodes, edges, groups, participants, steps, note
   * lines, lanes, segments, markers, ticks, columns, tiles, badges and bars.
   * The engines turn one unit into roughly 2 to 12 SVG elements, see
   * spec.test.ts, so this bounds one block to a few thousand elements.
   */
  units: 400,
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
/** Smallest linear axis max, below it the scale factor overflows. */
const AXIS_MIN = 1e-3;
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

/**
 * A bar value is a finite number. A numeric string such as "52.2" is accepted
 * because diagram-render converts with a unary plus; null, booleans and blank
 * strings are not, they would become 0 or 1.
 */
function isBarNumber(value: unknown): boolean {
  if (typeof value === "number") {
    return Number.isFinite(value);
  }
  return (
    typeof value === "string" && value.trim() !== "" && Number.isFinite(+value)
  );
}

const isNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

const isId = (v: unknown): v is string => typeof v === "string" && v !== "";

function checkNumber(key: string, item: unknown) {
  if (INDEX_KEYS.includes(key)) {
    need(
      typeof item === "number" &&
        Number.isInteger(item) &&
        item >= 0 &&
        item <= LIMITS.items,
      `spec: "${key}" must be an integer between 0 and ${LIMITS.items}`
    );
  } else if (NUMBER_KEYS.includes(key)) {
    need(
      typeof item === "number" &&
        Number.isFinite(item) &&
        Math.abs(item) <= NUMBER_BOUND,
      `spec: "${key}" must be a number within ±${NUMBER_BOUND}`
    );
  } else if (key === "font") {
    need(
      typeof item === "number" &&
        item >= FONT_RANGE[0] &&
        item <= FONT_RANGE[1],
      `spec: "font" must be a number between ${FONT_RANGE.join(" and ")}`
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
          `spec: "${key}" must be a short identifier`
        );
      }
      if (item !== undefined) {
        checkNumber(key, item);
      }
      walk(item, depth + 1);
    }
  }
}

/** Participant ids of a seq spec; steps may only refer to these. */
function checkSeq(spec: Record<string, unknown>) {
  need(
    Array.isArray(spec.participants) && Array.isArray(spec.steps),
    "seq: participants and steps are required"
  );
  const ids = new Set<string>();
  for (const p of spec.participants) {
    need(isObj(p) && isId(p.id), "seq: each participant needs an id");
    need(!ids.has(p.id), `seq: duplicate participant id "${p.id}"`);
    need(
      p.label === undefined || typeof p.label === "string",
      "seq: participant label must be a string"
    );
    ids.add(p.id);
  }
  const known = (id: unknown) => {
    need(isId(id) && ids.has(id), `seq: unknown participant "${String(id)}"`);
  };
  const steps = (list: unknown) => {
    need(Array.isArray(list), "seq: steps must be an array");
    for (const step of list) {
      need(isObj(step), "seq: each step must be an object");
      if (step.alt !== undefined) {
        need(typeof step.alt === "string", "seq: alt must be a string");
        need(
          step.elseLabel === undefined || typeof step.elseLabel === "string",
          "seq: elseLabel must be a string"
        );
        steps(step.steps ?? []);
        steps(step.elseSteps ?? []);
      } else if (step.note !== undefined) {
        need(
          Array.isArray(step.note) && step.note.length > 0,
          "seq: note needs a non-empty list of participant ids"
        );
        step.note.forEach(known);
        need(
          step.lines === undefined ||
            (Array.isArray(step.lines) &&
              step.lines.every((l) => typeof l === "string")),
          "seq: note lines must be strings"
        );
        need(
          step.label === undefined || typeof step.label === "string",
          "seq: note label must be a string"
        );
      } else if (step.msg !== undefined) {
        need(
          Array.isArray(step.msg) && step.msg.length === 2,
          'seq: msg must be a pair ["from", "to"]'
        );
        step.msg.forEach(known);
        need(
          step.label === undefined || typeof step.label === "string",
          "seq: message label must be a string"
        );
      } else {
        throw new Error("seq: each step needs msg, note or alt");
      }
    }
  };
  steps(spec.steps);
}

function checkLane(spec: Record<string, unknown>) {
  need(
    isObj(spec.axis) && Array.isArray(spec.lanes),
    "lane: axis and lanes are required"
  );
  const { axis } = spec;
  need(
    axis.kind === undefined ||
      axis.kind === "category" ||
      axis.kind === "linear",
    'lane: axis kind must be "category" or "linear"'
  );
  const linear = axis.kind === "linear";
  let max = 0;
  let colCount = 0;
  if (linear) {
    need(
      isNumber(axis.max) && axis.max >= AXIS_MIN && axis.max <= NUMBER_BOUND,
      `lane: axis max must be a number between ${AXIS_MIN} and ${NUMBER_BOUND}`
    );
    max = axis.max;
    if (axis.ticks !== undefined) {
      need(Array.isArray(axis.ticks), "lane: axis ticks must be an array");
      need(
        axis.ticks.every((t) => isNumber(t) && t >= 0 && t <= max),
        "lane: axis ticks must be numbers between 0 and max"
      );
    }
    need(
      axis.unit === undefined || typeof axis.unit === "string",
      "lane: axis unit must be a string"
    );
  } else {
    need(
      Array.isArray(axis.cols) &&
        axis.cols.length > 0 &&
        axis.cols.every((c) => typeof c === "string"),
      "lane: a category axis needs cols, a list of strings"
    );
    colCount = axis.cols.length;
  }
  for (const lane of spec.lanes) {
    need(isObj(lane), "lane: each lane must be an object");
    if (lane.segments === undefined) {
      continue;
    }
    need(Array.isArray(lane.segments), "lane: segments must be an array");
    for (const seg of lane.segments) {
      need(isObj(seg), "lane: each segment must be an object");
      if (linear) {
        need(
          isNumber(seg.start) &&
            isNumber(seg.end) &&
            seg.start >= 0 &&
            seg.end >= seg.start,
          "lane: a linear segment needs numbers start and end, 0 <= start <= end"
        );
      } else {
        need(
          typeof seg.col === "number" &&
            Number.isInteger(seg.col) &&
            seg.col >= 0 &&
            seg.col < colCount,
          `lane: a category segment needs a col between 0 and ${colCount - 1}`
        );
        need(
          seg.w === undefined || (isNumber(seg.w) && seg.w > 0),
          "lane: segment w must be a positive number"
        );
      }
    }
  }
  if (spec.markers !== undefined) {
    need(
      linear && Array.isArray(spec.markers),
      "lane: markers are an array and need a linear axis"
    );
    need(
      spec.markers.every(
        (m) => isObj(m) && isNumber(m.at) && m.at >= 0 && m.at <= max
      ),
      "lane: each marker needs a number at between 0 and max"
    );
  }
}

/** Number of output units the block asks the engine to draw. */
function countUnits(
  language: VmDiagramLanguage,
  spec: Record<string, unknown>
): number {
  const len = (v: unknown) => (Array.isArray(v) ? v.length : 0);
  switch (language) {
    case "flow":
      return len(spec.nodes) + len(spec.edges) + len(spec.groups);
    case "seq": {
      const steps = (list: unknown): number =>
        (list as Record<string, unknown>[]).reduce((sum, step) => {
          const lines = Array.isArray(step.lines) ? step.lines.length : 1;
          return (
            sum +
            1 +
            (step.note !== undefined ? lines : 0) +
            steps(step.steps ?? []) +
            steps(step.elseSteps ?? [])
          );
        }, 0);
      return len(spec.participants) + steps(spec.steps);
    }
    case "lane": {
      const axis = spec.axis as Record<string, unknown>;
      return (
        len(axis.cols) +
        len(axis.ticks) +
        len(spec.markers) +
        len(spec.lanes) +
        (spec.lanes as Record<string, unknown>[]).reduce(
          (sum, lane) => sum + len(lane.segments),
          0
        )
      );
    }
    default:
      return len(spec.items) + len(spec.rows);
  }
}

function checkShape(
  language: VmDiagramLanguage,
  spec: Record<string, unknown>
) {
  switch (language) {
    case "flow": {
      const { nodes, edges } = spec;
      need(
        Array.isArray(nodes) && nodes.length > 0,
        "flow: nodes array is required"
      );
      if (edges !== undefined) {
        need(Array.isArray(edges), "flow: edges must be an array");
        edges.forEach((edge) =>
          need(
            !isObj(edge) ||
              edge.w === undefined ||
              EDGE_WIDTHS.includes(edge.w as number),
            `flow: edge w must be one of ${EDGE_WIDTHS.join(", ")}`
          )
        );
      }
      break;
    }
    case "seq":
      checkSeq(spec);
      break;
    case "lane":
      checkLane(spec);
      break;
    case "kpis": {
      const { items } = spec;
      need(
        Array.isArray(items) && items.length > 0,
        "kpis: items array is required"
      );
      items.forEach((item) =>
        need(
          isObj(item) &&
            typeof item.label === "string" &&
            typeof item.value === "string",
          "kpis: each item needs a string label and value"
        )
      );
      break;
    }
    case "badge": {
      const { items } = spec;
      need(
        Array.isArray(items) && items.length > 0,
        "badge: items array is required"
      );
      items.forEach((item) =>
        need(
          isObj(item) && typeof item.text === "string",
          "badge: each item needs a text"
        )
      );
      break;
    }
    case "bar": {
      const { rows } = spec;
      need(
        Array.isArray(rows) && rows.length > 0,
        "bar: rows array is required"
      );
      rows.forEach((row) =>
        need(
          isObj(row) &&
            typeof row.label === "string" &&
            isBarNumber(row.a) &&
            (row.b === undefined || isBarNumber(row.b)),
          "bar: each row needs a label and a finite number a, and b if given"
        )
      );
      break;
    }
  }

  if (language === "kpis" || language === "badge") {
    for (const item of spec.items as Record<string, unknown>[]) {
      need(
        item.tone === undefined || TONES.includes(item.tone as string),
        `tone must be one of ${TONES.join(", ")}`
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
  text: string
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
  need(
    countUnits(language, spec) <= LIMITS.units,
    `spec draws too much: at most ${LIMITS.units} items in total`
  );
  return spec;
}
