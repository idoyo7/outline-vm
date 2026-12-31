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
   * lines, lanes, segments, markers, ticks, columns, tiles, badges and bars,
   * plus the lines the engines fold label and sub texts into (see countUnits).
   * Every unit is roughly 1 to 8 SVG elements, see render.test.ts.
   */
  units: 400,
};

/** Languages whose block body is a JSON spec; "svg" holds markup. */
export type VmSpecLanguage = Exclude<VmDiagramLanguage, "svg">;

const TONES = ["good", "warn", "bad", "info"];

/** Values the engine puts into class names and style attributes. */
const IDENTIFIER = /^[A-Za-z0-9_-]{1,32}$/;
const IDENTIFIER_KEYS = ["kind", "layer", "tone", "style", "speed"];
/** Keys whose value names something the engines look up in a plain object. */
const NAME_KEYS = ["id", ...IDENTIFIER_KEYS];
const EDGE_WIDTHS = [1, 2, 3];

/** Grid positions the engine uses as array indexes: integers in 0..items. */
const INDEX_KEYS = ["row", "col"];
/** Pixel and column-width factors the engine uses as they are: bounded. */
const SIZE_KEYS = ["pad", "w"];
const SIZE_BOUND = 1e6;
/**
 * Linear axis values. The engine only uses them as ratios (v / max * width), so
 * the absolute size is free (blog specs hold byte and row counts) and only
 * non-finite values and runaway ratios are refused.
 */
const SCALE_KEYS = ["start", "end", "at", "max"];
const SCALE_BOUND = 1e15;
/** A segment may run past the axis max, by this factor at most. */
const SCALE_RATIO = 10;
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
  } else if (SIZE_KEYS.includes(key)) {
    need(
      typeof item === "number" &&
        Number.isFinite(item) &&
        Math.abs(item) <= SIZE_BOUND,
      `spec: "${key}" must be a number within ±${SIZE_BOUND}`
    );
    if (key === "pad") {
      need(item >= 0, 'spec: "pad" must not be negative');
    }
  } else if (SCALE_KEYS.includes(key)) {
    need(
      typeof item === "number" &&
        Number.isFinite(item) &&
        Math.abs(item) <= SCALE_BOUND,
      `spec: "${key}" must be a number within ±${SCALE_BOUND}`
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
      // The engines keep ids and kinds as keys of plain objects, where a name
      // such as "__proto__" or "constructor" would find an inherited value.
      // Refused here, so the vendored engines stay as upstream wrote them.
      need(
        !NAME_KEYS.includes(key) ||
          typeof item !== "string" ||
          !(item in Object.prototype),
        `spec: "${key}" must not be the name of an Object property, such as "constructor"`
      );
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
      need(
        [step.alt, step.note, step.msg].filter((v) => v !== undefined).length <=
          1,
        "seq: a step is one of msg, note or alt, not several"
      );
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
      isNumber(axis.max) && axis.max >= AXIS_MIN && axis.max <= SCALE_BOUND,
      `lane: axis max must be a number between ${AXIS_MIN} and ${SCALE_BOUND}`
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
            seg.end >= seg.start &&
            seg.end <= max * SCALE_RATIO,
          `lane: a linear segment needs numbers start and end, 0 <= start <= end <= ${SCALE_RATIO} x max`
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
          seg.w === undefined ||
            (isNumber(seg.w) && seg.w > 0 && seg.w <= colCount),
          `lane: segment w must be a positive number up to ${colCount} (the number of cols)`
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

/**
 * Text wrapping of the engines (vendor/flow.js, seq.js and lane.js share it):
 * a character is 0.98 em wide above U+2E80 and 0.56 em otherwise, a line breaks
 * at the last space or separator before the width is exceeded, else by force.
 */
const charWidth = (ch: string, font: number) =>
  (ch.charCodeAt(0) > 0x2e80 ? 0.98 : 0.56) * font;
/** Counts UTF-16 code units, as the engines do (a surrogate is 0.98 em). */
const textWidth = (text: string, font: number) => {
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    width += charWidth(text[i], font);
  }
  return width;
};

function wrapLines(value: unknown, maxWidth: number, font: number): number {
  const text = String(value);
  let lines = 0;
  let line = "";
  let brk = -1;
  for (let i = 0; i < text.length; i++) {
    line += text[i];
    if (text[i] === " " || "·/,→-)]}".includes(text[i])) {
      brk = line.length;
    }
    if (textWidth(line, font) > maxWidth && line.length > 1) {
      lines++;
      line = brk > 0 && brk < line.length ? line.slice(brk) : text[i];
      brk = -1;
    }
  }
  if (line.replace(/\s+$/, "")) {
    lines++;
  }
  return Math.max(1, lines);
}

/** Engine constants: flow.js NODE_W, seq.js PBOX_W, lane.js GUTTER_W, COL_W. */
const FLOW_NODE_W = 146;
const SEQ_BOX_W = 142;
const LANE_GUTTER_W = 118;
const LANE_COL_W = 150;
const LANE_COL_PAD = 6;
/** lane.js wrap2 keeps at most two lines of a segment label or sub. */
const LANE_SEGMENT_LINES = 2;

/**
 * Number of output units the block asks the engine to draw: the structural
 * units plus the lines the engine folds label and sub texts into, as every
 * line is a <text> element of its own.
 */
function countUnits(
  language: VmSpecLanguage,
  spec: Record<string, unknown>
): number {
  const len = (v: unknown) => (Array.isArray(v) ? v.length : 0);
  const list = (v: unknown) =>
    (Array.isArray(v) ? v : []).filter(isObj) as Record<string, unknown>[];
  const scale = +(spec.font as number) > 0 ? +(spec.font as number) : 1;
  const text = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
  switch (language) {
    case "flow":
      return (
        len(spec.nodes) +
        len(spec.edges) +
        len(spec.groups) +
        list(spec.nodes).reduce((sum, node) => {
          const sub = text(node.sub);
          return (
            sum +
            wrapLines(
              text(node.label) ?? node.id,
              FLOW_NODE_W - 18,
              12.5 * scale
            ) +
            (sub ? wrapLines(sub, FLOW_NODE_W - 14, 10 * scale) : 0)
          );
        }, 0)
      );
    case "seq": {
      const steps = (items: unknown): number =>
        list(items).reduce(
          (sum, step) =>
            sum +
            1 +
            (step.note !== undefined
              ? Array.isArray(step.lines)
                ? step.lines.length
                : 1
              : 0) +
            (step.alt !== undefined
              ? steps(step.steps) + steps(step.elseSteps)
              : 0),
          0
        );
      return (
        len(spec.participants) +
        list(spec.participants).reduce(
          (sum, p) =>
            sum + wrapLines(text(p.label) ?? p.id, SEQ_BOX_W - 14, 12),
          0
        ) +
        steps(spec.steps)
      );
    }
    case "lane": {
      const axis = spec.axis as Record<string, unknown>;
      const category = axis.kind !== "linear";
      const laneLines = list(spec.lanes).reduce((sum, lane) => {
        const label = text(lane.label);
        const sub = text(lane.sub);
        const segmentLines = list(lane.segments).reduce((inner, seg) => {
          const fold = (value: unknown, font: number) => {
            const t = text(value);
            if (!t) {
              return 0;
            }
            // A linear segment is as wide as its neighbours let it be.
            return category
              ? Math.min(
                  LANE_SEGMENT_LINES,
                  wrapLines(t, LANE_COL_W - LANE_COL_PAD * 2, font)
                )
              : LANE_SEGMENT_LINES;
          };
          // An empty segment without a label gets the engine's "none" text.
          // On a linear axis a crowded segment can fold it into two lines.
          const none = seg.empty && !seg.label ? (category ? 1 : 2) : 0;
          return (
            inner +
            none +
            fold(seg.label, 12 * scale) +
            fold(seg.sub, 9.5 * scale)
          );
        }, 0);
        return (
          sum +
          wrapLines(label ?? "", LANE_GUTTER_W - 10, 12.5 * scale) +
          (sub ? wrapLines(sub, LANE_GUTTER_W - 10, 9.5 * scale) : 0) +
          segmentLines
        );
      }, 0);
      return (
        // Only the axis kind in use draws: columns, or ticks (two by default).
        (category
          ? len(axis.cols)
          : len(axis.ticks) === 0
            ? 2
            : len(axis.ticks)) +
        len(spec.markers) +
        len(spec.lanes) +
        list(spec.lanes).reduce((sum, lane) => sum + len(lane.segments), 0) +
        laneLines
      );
    }
    default:
      return len(spec.items) + len(spec.rows);
  }
}

function checkShape(language: VmSpecLanguage, spec: Record<string, unknown>) {
  switch (language) {
    case "flow": {
      const { nodes, edges } = spec;
      need(
        Array.isArray(nodes) && nodes.length > 0,
        "flow: nodes array is required"
      );
      // Nodes are unique among nodes, groups among groups. A group may reuse
      // a node id: the blog wraps a single node in a same-named group, and the
      // engine always resolves an edge end to the node in that case.
      const nodeIds = new Set<string>();
      for (const node of nodes) {
        need(isObj(node), "flow: each node must be an object");
        need(isId(node.id), "flow: each node needs a non-empty string id");
        need(!nodeIds.has(node.id), `flow: duplicate node id "${node.id}"`);
        nodeIds.add(node.id);
      }
      // A group is an edge end too (the engine draws it around its members).
      const groupIds = new Set<string>();
      const { groups } = spec;
      if (groups !== undefined) {
        need(Array.isArray(groups), "flow: groups must be an array");
        for (const group of groups) {
          need(isObj(group) && isId(group.id), "flow: each group needs an id");
          need(
            Array.isArray(group.members) && group.members.length > 0,
            `flow: group "${group.id}" needs a non-empty members list`
          );
          for (const member of group.members) {
            need(
              isId(member) && nodeIds.has(member),
              `flow: group "${group.id}" has an unknown member "${String(member)}"`
            );
          }
          need(
            !groupIds.has(group.id),
            `flow: duplicate group id "${group.id}"`
          );
          groupIds.add(group.id);
        }
      }
      if (edges !== undefined) {
        need(Array.isArray(edges), "flow: edges must be an array");
        for (const edge of edges) {
          need(isObj(edge), "flow: each edge must be an object");
          need(
            edge.w === undefined || EDGE_WIDTHS.includes(edge.w as number),
            `flow: edge w must be one of ${EDGE_WIDTHS.join(", ")}`
          );
          for (const end of [edge.from, edge.to]) {
            need(
              isId(end) && (nodeIds.has(end) || groupIds.has(end)),
              `flow: edge refers to an unknown node or group "${String(end)}"`
            );
          }
        }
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
  language: VmSpecLanguage,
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
  const units = countUnits(language, spec);
  need(
    units <= LIMITS.units,
    `spec draws too much: ${units} units (items plus wrapped text lines), at most ${LIMITS.units}. Shorten the labels or lower font`
  );
  return spec;
}
