import { LIMITS, parseSpec } from "./spec";

describe("parseSpec", () => {
  it("accepts a valid spec for each language", () => {
    expect(() =>
      parseSpec("flow", '{"nodes":[{"id":"a","label":"A","kind":"src"}]}')
    ).not.toThrow();
    expect(() =>
      parseSpec("seq", '{"participants":[],"steps":[]}')
    ).not.toThrow();
    expect(() =>
      parseSpec("lane", '{"axis":{"kind":"category","cols":["a"]},"lanes":[]}')
    ).not.toThrow();
    expect(() =>
      parseSpec("kpis", '{"items":[{"label":"a","value":"1","tone":"good"}]}')
    ).not.toThrow();
    expect(() =>
      parseSpec("badge", '{"items":[{"text":"x","tone":"warn"}]}')
    ).not.toThrow();
    expect(() =>
      parseSpec("bar", '{"rows":[{"label":"a","a":40}]}')
    ).not.toThrow();
  });

  it("rejects text that is not a JSON object", () => {
    expect(() => parseSpec("flow", "{nodes")).toThrow(/Invalid JSON/);
    expect(() => parseSpec("flow", "[1]")).toThrow(/JSON object/);
  });

  it("rejects a missing required shape", () => {
    expect(() => parseSpec("flow", "{}")).toThrow(/nodes/);
    expect(() => parseSpec("bar", '{"rows":[{"label":"a"}]}')).toThrow(
      /finite number/
    );
    expect(() =>
      parseSpec("kpis", '{"items":[{"label":"a","value":1}]}')
    ).toThrow(/string/);
  });

  it("rejects values outside the allowed sets", () => {
    expect(() =>
      parseSpec("badge", '{"items":[{"text":"x","tone":"loud"}]}')
    ).toThrow(/tone/);
    expect(() =>
      parseSpec("flow", '{"nodes":[{"id":"a"}],"edges":[{"w":9}]}')
    ).toThrow(/w must/);
    expect(() =>
      parseSpec(
        "lane",
        '{"axis":{},"lanes":[{"segments":[{"kind":"x;background:url(//e)"}]}]}'
      )
    ).toThrow(/identifier/);
  });

  it("rejects numbers that would stall the engine", () => {
    expect(() =>
      parseSpec("flow", '{"nodes":[{"id":"a","label":"A","row":1000000000}]}')
    ).toThrow(/row/);
    expect(() =>
      parseSpec("flow", '{"nodes":[{"id":"a","col":"1e9"}]}')
    ).toThrow(/col/);
    expect(() =>
      parseSpec("flow", '{"nodes":[{"id":"a","label":["x"]}]}')
    ).toThrow(/label/);
    expect(() =>
      parseSpec("flow", '{"nodes":[{"id":"a"}],"font":1e-9}')
    ).toThrow(/font/);
    expect(() => parseSpec("lane", '{"axis":{"max":1e16},"lanes":[]}')).toThrow(
      /max/
    );
  });

  it("takes large linear axes, which are only ratios", () => {
    const lane = (max: number, seg: object) =>
      JSON.stringify({
        axis: { kind: "linear", max, ticks: [0, max] },
        lanes: [{ label: "l", segments: [seg] }],
        markers: [{ at: max }],
      });
    expect(() =>
      parseSpec("lane", lane(259567096, { start: 0, end: 259567096 }))
    ).not.toThrow();
    expect(() =>
      parseSpec("lane", lane(1e15, { start: 0, end: 1e15 }))
    ).not.toThrow();
    expect(() => parseSpec("lane", lane(1e16, { start: 0, end: 1 }))).toThrow(
      /max/
    );
    // A runaway ratio is refused.
    expect(() => parseSpec("lane", lane(10, { start: 0, end: 1e5 }))).toThrow(
      /linear segment/
    );
    expect(() => parseSpec("lane", lane(10, { start: 0, end: 1e3 }))).toThrow(
      /linear segment/
    );
    expect(() =>
      parseSpec("lane", lane(10, { start: 0, end: 100 }))
    ).not.toThrow();
  });

  it("explains a refusal with the counted units", () => {
    const flow = JSON.stringify({
      font: 3,
      nodes: Array.from({ length: 30 }, (_, i) => ({
        id: `n${i}`,
        label: "가".repeat(600),
      })),
    });
    expect(() => parseSpec("flow", flow)).toThrow(/\d+ units.*lower font/);
  });

  it("counts the none text and the default ticks of a lane", () => {
    const lane = (count: number, axis: object, seg: object) =>
      JSON.stringify({
        axis,
        lanes: Array.from({ length: count }, () => ({ segments: [seg] })),
      });
    // Per lane: the lane, its label line, the segment and the "none" text = 4.
    const cols = (n: number) => ({
      kind: "category",
      cols: Array.from({ length: n }, () => "a"),
    });
    const empty = { col: 0, empty: true };
    expect(() => parseSpec("lane", lane(99, cols(4), empty))).not.toThrow();
    expect(() => parseSpec("lane", lane(99, cols(5), empty))).toThrow(
      /too much/
    );
    // Linear lane: 3 per lane, and two default ticks (0 and max) = 401.
    const seg = { start: 0, end: 1 };
    expect(() =>
      parseSpec("lane", lane(133, { kind: "linear", max: 10 }, seg))
    ).toThrow(/too much/);
    expect(() =>
      parseSpec("lane", lane(133, { kind: "linear", max: 10, ticks: [0] }, seg))
    ).not.toThrow();
    // An empty ticks array also draws the two default ticks.
    expect(() =>
      parseSpec("lane", lane(133, { kind: "linear", max: 10, ticks: [] }, seg))
    ).toThrow(/too much/);
  });

  it("bounds a category segment width by the number of cols", () => {
    const lane = (w: number) =>
      JSON.stringify({
        axis: { kind: "category", cols: ["a", "b", "c"] },
        lanes: [{ label: "l", segments: [{ col: 0, w }] }],
      });
    expect(() => parseSpec("lane", lane(3))).not.toThrow();
    expect(() => parseSpec("lane", lane(0.5))).not.toThrow();
    expect(() => parseSpec("lane", lane(4))).toThrow(/segment w/);
    expect(() => parseSpec("lane", lane(1e6))).toThrow(/segment w/);
  });

  it("counts only the columns or ticks of the axis kind in use", () => {
    const lane = (axis: object) =>
      JSON.stringify({
        axis,
        lanes: Array.from({ length: 101 }, () => ({ label: "l" })),
      });
    const unused = Array.from({ length: 200 }, () => "a");
    // 101 lanes + 101 label lines + 2 default ticks = 204; unused cols are free.
    expect(() =>
      parseSpec("lane", lane({ kind: "linear", max: 10, cols: unused }))
    ).not.toThrow();
    // A category axis ignores ticks the same way.
    expect(() =>
      parseSpec(
        "lane",
        lane({ kind: "category", cols: ["a"], ticks: unused.map(() => 0) })
      )
    ).not.toThrow();
    // The columns of a category axis still count.
    expect(() =>
      parseSpec("lane", lane({ kind: "category", cols: unused }))
    ).toThrow(/too much/);
  });

  it("requires a unique non-empty string id on every flow node", () => {
    const flow = (nodes: unknown[], groups?: unknown[]) =>
      JSON.stringify({ nodes, ...(groups ? { groups } : {}) });
    for (const bad of [{ label: "API" }, { id: "" }, { id: 1 }]) {
      expect(() => parseSpec("flow", flow([bad]))).toThrow(/needs a non-empty/);
    }
    expect(() => parseSpec("flow", flow([{ id: "a" }, { id: "a" }]))).toThrow(
      /duplicate node id "a"/
    );
    expect(() =>
      parseSpec(
        "flow",
        flow(
          [{ id: "a" }],
          [
            { id: "g", members: ["a"] },
            { id: "g", members: ["a"] },
          ]
        )
      )
    ).toThrow(/duplicate group id "g"/);
    // A group member must be a node, not another group.
    expect(() =>
      parseSpec(
        "flow",
        flow(
          [{ id: "a" }],
          [
            { id: "g", members: ["a"] },
            { id: "h", members: ["g"] },
          ]
        )
      )
    ).toThrow(/unknown member "g"/);
    // The blog wraps one node in a same-named group; the engine draws the node.
    expect(() =>
      parseSpec("flow", flow([{ id: "a" }], [{ id: "a", members: ["a"] }]))
    ).not.toThrow();
  });

  it("counts a surrogate pair as two code units, like the engines", () => {
    const flow = (label: string) =>
      JSON.stringify({
        font: 3,
        nodes: Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, label })),
      });
    const emoji = "😀".repeat(40);
    const unitsOf = (label: string) => {
      try {
        parseSpec("flow", flow(label));
        return 0;
      } catch (e) {
        return Number(/(\d+) units/.exec((e as Error).message)![1]);
      }
    };
    // 40 emoji are 80 units wide, as much as 80 Hangul characters.
    expect(unitsOf(emoji)).toBe(unitsOf("가".repeat(80)));
  });

  it("rejects specs over the size limits", () => {
    const longString = JSON.stringify({
      items: [{ text: "x".repeat(LIMITS.str + 1) }],
    });
    expect(() => parseSpec("badge", longString)).toThrow(/too long/);

    const manyItems = JSON.stringify({
      items: Array.from({ length: LIMITS.items + 1 }, () => ({ text: "x" })),
    });
    expect(() => parseSpec("badge", manyItems)).toThrow(/too long/);

    expect(() => parseSpec("badge", " ".repeat(LIMITS.specChars + 1))).toThrow(
      /too large/
    );
  });

  describe("flow references", () => {
    const flow = (spec: object) => JSON.stringify(spec);
    const nodes = [{ id: "a" }, { id: "b" }];

    it("rejects an edge end or group member that does not exist", () => {
      expect(() =>
        parseSpec("flow", flow({ nodes, edges: [{ from: "a", to: "bb" }] }))
      ).toThrow(/unknown node or group "bb"/);
      expect(() =>
        parseSpec(
          "flow",
          flow({ nodes, groups: [{ id: "g", members: ["a", "x"] }] })
        )
      ).toThrow(/unknown member "x"/);
    });

    it("takes a group as an edge end", () => {
      expect(() =>
        parseSpec(
          "flow",
          flow({
            nodes,
            groups: [{ id: "g", members: ["a"] }],
            edges: [{ from: "g", to: "b" }],
          })
        )
      ).not.toThrow();
    });

    it("rejects a negative group pad", () => {
      expect(() =>
        parseSpec(
          "flow",
          flow({ nodes, groups: [{ id: "g", members: ["a"], pad: -40 }] })
        )
      ).toThrow(/pad/);
    });
  });

  describe("names the engines use as object keys", () => {
    it("refuses ids and kinds that Object.prototype already has", () => {
      expect(() =>
        parseSpec("seq", '{"participants":[{"id":"constructor"}],"steps":[]}')
      ).toThrow(/Object property/);
      expect(() => parseSpec("flow", '{"nodes":[{"id":"toString"}]}')).toThrow(
        /Object property/
      );
      expect(() =>
        parseSpec(
          "lane",
          '{"axis":{"cols":["c"]},"lanes":[{"segments":[{"col":0,"kind":"constructor"}]}]}'
        )
      ).toThrow(/Object property/);
      // JSON.parse makes "__proto__" an own key, which is refused as a key.
      expect(() =>
        parseSpec("seq", '{"participants":[{"id":"__proto__"}],"steps":[]}')
      ).toThrow(/Object property/);
    });
  });

  describe("seq", () => {
    const seq = (steps: unknown[], participants = [{ id: "a" }, { id: "b" }]) =>
      JSON.stringify({ participants, steps });

    it("accepts msg, note and alt steps", () => {
      expect(() =>
        parseSpec(
          "seq",
          seq([
            { msg: ["a", "b"], label: "x" },
            { note: ["a", "b"], lines: ["n"] },
            { alt: "c", steps: [{ msg: ["b", "a"] }], elseSteps: [] },
          ])
        )
      ).not.toThrow();
    });

    it("takes exactly one of alt, note and msg per step", () => {
      expect(() =>
        parseSpec("seq", seq([{ alt: "c", msg: ["a", "q"] }]))
      ).toThrow(/not several/);
      expect(() =>
        parseSpec("seq", seq([{ note: ["a"], msg: ["a", "b"] }]))
      ).toThrow(/not several/);
    });

    it("does not count the children of a step that does not draw them", () => {
      const children = Array.from({ length: 200 }, () => ({ msg: ["a", "b"] }));
      expect(() =>
        parseSpec(
          "seq",
          seq([{ msg: ["a", "b"], steps: children, elseSteps: children }])
        )
      ).not.toThrow();
      expect(() =>
        parseSpec(
          "seq",
          seq([{ alt: "c", steps: children, elseSteps: children }])
        )
      ).toThrow(/draws too much/);
    });

    it("counts steps with malformed children without a TypeError", () => {
      expect(() =>
        parseSpec("seq", seq([{ msg: ["a", "b"], steps: 5 }]))
      ).not.toThrow(TypeError);
      expect(() =>
        parseSpec("seq", seq([{ note: ["a"], steps: [null] }]))
      ).not.toThrow(TypeError);
    });

    it("rejects steps the engine would ignore or mis-draw", () => {
      expect(() => parseSpec("seq", seq([{ from: "a", to: "b" }]))).toThrow(
        /msg, note or alt/
      );
      expect(() => parseSpec("seq", seq([{ msg: ["a", "zz"] }]))).toThrow(
        /unknown participant "zz"/
      );
      expect(() => parseSpec("seq", seq([{ msg: ["a"] }]))).toThrow(/pair/);
      expect(() => parseSpec("seq", seq([{ note: ["q"] }]))).toThrow(
        /unknown participant/
      );
      expect(() =>
        parseSpec("seq", seq([{ alt: "c", steps: [{ msg: ["a", "q"] }] }]))
      ).toThrow(/unknown participant/);
      expect(() =>
        parseSpec("seq", seq([], [{ id: "a" }, { id: "a" }]))
      ).toThrow(/duplicate/);
    });
  });

  describe("lane", () => {
    const lane = (spec: object) => JSON.stringify({ lanes: [], ...spec });
    const category = { kind: "category", cols: ["x", "y"] };

    it("checks category columns and segment col", () => {
      const seg = (s: object) =>
        lane({ axis: category, lanes: [{ segments: [s] }] });
      expect(() => parseSpec("lane", seg({ col: 1 }))).not.toThrow();
      expect(() => parseSpec("lane", seg({ start: 0, end: 1 }))).toThrow(/col/);
      expect(() => parseSpec("lane", seg({ col: 2 }))).toThrow(/col/);
      expect(() => parseSpec("lane", seg({ col: 0, w: 0 }))).toThrow(/w/);
      expect(() =>
        parseSpec("lane", lane({ axis: { kind: "category" } }))
      ).toThrow(/cols/);
      expect(() =>
        parseSpec("lane", lane({ axis: { kind: "bogus" } }))
      ).toThrow(/kind/);
    });

    it("checks the linear axis range, ticks and markers", () => {
      const linear = (axis: object, rest: object = {}) =>
        lane({ axis: { kind: "linear", ...axis }, ...rest });
      expect(() =>
        parseSpec(
          "lane",
          linear(
            { max: 100, ticks: [0, 50, 100] },
            {
              lanes: [{ segments: [{ start: 0, end: 120 }] }],
              markers: [{ at: 10 }],
            }
          )
        )
      ).not.toThrow();
      for (const max of [undefined, 0, -5, 1e-9, 1e16, "9"]) {
        expect(() => parseSpec("lane", linear({ max }))).toThrow(/max/);
      }
      expect(() =>
        parseSpec("lane", linear({ max: 10, ticks: [0, "5"] }))
      ).toThrow(/ticks/);
      expect(() => parseSpec("lane", linear({ max: 10, ticks: [11] }))).toThrow(
        /ticks/
      );
      expect(() =>
        parseSpec(
          "lane",
          linear({ max: 10 }, { lanes: [{ segments: [{ col: 0 }] }] })
        )
      ).toThrow(/start and end/);
      expect(() =>
        parseSpec(
          "lane",
          linear({ max: 10 }, { lanes: [{ segments: [{ start: 5, end: 1 }] }] })
        )
      ).toThrow(/start/);
      expect(() =>
        parseSpec("lane", linear({ max: 10 }, { markers: [{ at: 99 }] }))
      ).toThrow(/marker/);
      expect(() =>
        parseSpec("lane", lane({ axis: category, markers: [{ at: 1 }] }))
      ).toThrow(/linear/);
    });
  });

  describe("bar", () => {
    const bar = (row: object) =>
      JSON.stringify({ rows: [{ label: "r", ...row }] });

    it("accepts finite numbers and numeric strings, as diagram-render does", () => {
      expect(() => parseSpec("bar", bar({ a: 0, b: 12.5 }))).not.toThrow();
      expect(() => parseSpec("bar", bar({ a: "52.2" }))).not.toThrow();
    });

    it("rejects null, booleans, blank and non-numeric values", () => {
      for (const bad of [null, true, false, "", "  ", "x", [], {}]) {
        expect(() => parseSpec("bar", bar({ a: bad }))).toThrow(
          /finite number/
        );
        expect(() => parseSpec("bar", bar({ a: 1, b: bad }))).toThrow(
          /finite number/
        );
      }
    });
  });

  it("limits the output units of a whole block", () => {
    const steps = (n: number) =>
      Array.from({ length: n }, () => ({ msg: ["a", "b"] }));
    const seq = (groups: number) =>
      JSON.stringify({
        participants: [{ id: "a" }, { id: "b" }],
        steps: Array.from({ length: groups }, () => ({
          alt: "c",
          steps: steps(150),
        })),
      });
    expect(() => parseSpec("seq", seq(2))).not.toThrow();
    expect(() => parseSpec("seq", seq(3))).toThrow(/too much/);

    // Many note lines inside a few steps count as well.
    const notes = JSON.stringify({
      participants: [{ id: "a" }],
      steps: Array.from({ length: 5 }, () => ({
        note: ["a"],
        lines: Array.from({ length: 100 }, () => "x"),
      })),
    });
    expect(() => parseSpec("seq", notes)).toThrow(/too much/);
  });
});
