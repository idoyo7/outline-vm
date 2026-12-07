import { checkGeometry, renderVmDiagram } from "./render";
import { LIMITS, parseSpec } from "./spec";

const render = (
  language: Parameters<typeof renderVmDiagram>[0],
  spec: object
) => {
  const element = document.createElement("div");
  element.append(renderVmDiagram(language, JSON.stringify(spec)));
  return element;
};

describe("renderVmDiagram", () => {
  it("keeps the names of two lanes apart when the bars are short", () => {
    const name = "가나다라마바사아자차카타파하 ".repeat(5);
    const lane = render("lane", {
      axis: { kind: "category", cols: ["c"] },
      lanes: [
        { label: name, sub: name, segments: [{ col: 0, label: "s" }] },
        { label: name, sub: name, segments: [{ col: 0, label: "t" }] },
      ],
    });
    const svg = lane.querySelector("svg") as SVGElement;
    const height = Number(svg.getAttribute("viewBox")?.split(" ")[3]);
    const ys = Array.from(
      svg.querySelectorAll("text.lane-nlabel, text.lane-nsub")
    ).map((t) => Number(t.getAttribute("y")));
    expect(ys.length).toBeGreaterThan(8);
    // Lines of one name block are 15 or 12 apart; two blocks must not overlap.
    const sorted = [...ys].sort((a, b) => a - b);
    const gaps = sorted.slice(1).map((y, i) => y - sorted[i]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(11);
    // The first lane's last line stays above the second lane's first line.
    const rects = Array.from(svg.querySelectorAll("g.lane-seg rect")).map((r) =>
      Number(r.getAttribute("y"))
    );
    expect(rects[1] - rects[0]).toBeGreaterThan((sorted.length / 2) * 12 - 1);
    expect(sorted[sorted.length - 1]).toBeLessThan(height);
  });

  it("refuses a drawing with a rect of negative size", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 10 10");
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("width", "-54");
    rect.setAttribute("height", "5");
    svg.append(rect);
    expect(() => checkGeometry("flow", svg)).toThrow(/invalid size/);
  });

  it("draws an svg for flow, seq and lane", () => {
    const flow = render("flow", {
      nodes: [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ],
      edges: [{ from: "a", to: "b" }],
      token: true,
      caption: "cap",
    });
    expect(flow.querySelector("figure.vm-flow svg.flow-svg")).not.toBeNull();
    expect(flow.querySelector("figcaption")?.textContent).toBe("cap");

    const seq = render("seq", {
      participants: [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ],
      steps: [{ msg: ["a", "b"], label: "hi" }],
    });
    expect(seq.querySelector("svg.seq-svg")).not.toBeNull();
    expect(seq.querySelector("line.sq-msg-line")).not.toBeNull();
    expect(seq.querySelector("text.sq-msg-label")?.textContent).toBe("hi");

    const lane = render("lane", {
      axis: { kind: "category", cols: ["c"] },
      lanes: [{ label: "L", segments: [{ col: 0, label: "s" }] }],
    });
    expect(lane.querySelector("svg.lane-svg")).not.toBeNull();
    expect(lane.querySelector("g.lane-seg rect")).not.toBeNull();
  });

  it("wraps engine svgs in a scroller with a minimum width, others not", () => {
    const specs = {
      flow: {
        nodes: [
          { id: "a", label: "A" },
          { id: "b", label: "B" },
        ],
        edges: [{ from: "a", to: "b" }],
        caption: "cap",
      },
      seq: {
        participants: [
          { id: "a", label: "A" },
          { id: "b", label: "B" },
        ],
        steps: [{ msg: ["a", "b"], label: "hi" }],
      },
      lane: {
        axis: { kind: "category", cols: ["c"] },
        lanes: [{ label: "L", segments: [{ col: 0, label: "s" }] }],
      },
    };
    for (const [language, spec] of Object.entries(specs)) {
      const el = render(language as "flow", spec);
      const svg = el.querySelector(".vm-scroll > svg") as SVGElement;
      expect(svg).not.toBeNull();
      const scroll = el.querySelector(".vm-scroll") as HTMLElement;
      expect(scroll.getAttribute("tabindex")).toBe("0");
      expect(scroll.getAttribute("role")).toBe("group");
      const caption = (spec as { caption?: string }).caption;
      expect(scroll.getAttribute("aria-label")).toBe(
        caption ?? `${language} diagram`
      );
      expect(el.querySelector("figure > figcaption")?.textContent).toBe(
        caption
      );
      const width = Number(svg.getAttribute("viewBox")?.split(/\s+/)[2]);
      expect(svg.style.getPropertyValue("--vm-min-width")).toBe(
        `${Math.round(width * 0.85)}px`
      );
    }
    expect(
      render("flow", specs.flow).querySelector(".vm-scroll figcaption")
    ).toBeNull();
    const plain = [
      render("kpis", { items: [{ label: "a", value: "1" }] }),
      render("badge", { items: [{ text: "ok" }] }),
      render("bar", { rows: [{ label: "a", a: 50 }] }),
    ];
    for (const el of plain) {
      expect(el.querySelector(".vm-scroll")).toBeNull();
    }
  });

  it("builds kpis, badges and bars from text, never markup", () => {
    const kpis = render("kpis", {
      items: [{ label: "<img src=x onerror=1>", value: "1", tone: "good" }],
    });
    expect(kpis.querySelector("img")).toBeNull();
    expect(kpis.querySelector(".vm-kpi.tone-good .vm-kpi-l")?.textContent).toBe(
      "<img src=x onerror=1>"
    );

    const badge = render("badge", { items: [{ text: "ok", tone: "info" }] });
    expect(badge.querySelector(".vm-badge.tone-info")?.textContent).toBe("ok");

    const bar = render("bar", { rows: [{ label: "r", a: 150, b: 20 }] });
    expect(
      bar.querySelector(".vm-bar.split .a")?.getAttribute("style")
    ).toContain("100%");
    expect(bar.querySelector(".rd-bar-v")?.textContent).toBe("100% / 20%");
  });

  it("draws the bars of a linear lane axis", () => {
    const lane = render("lane", {
      axis: { kind: "linear", max: 100, ticks: [0, 50, 100] },
      lanes: [{ label: "L", segments: [{ start: 10, end: 60, label: "s" }] }],
      markers: [{ at: 50, label: "m" }],
    });
    expect(lane.querySelector("g.lane-seg rect")).not.toBeNull();
    expect(lane.querySelectorAll("line.lane-axis-tick")).toHaveLength(3);
    expect(lane.querySelector("line.lane-marker-line")).not.toBeNull();
  });

  it("returns a detached element and throws on an invalid spec", () => {
    expect(() => renderVmDiagram("flow", "{}")).toThrow();
    expect(
      renderVmDiagram("badge", '{"items":[{"text":"x"}]}').parentNode
    ).toBeNull();
  });

  it("shows an error for a reference to an unknown participant", () => {
    const spec = {
      participants: [{ id: "a", label: "A" }],
      steps: [{ msg: ["a", "zz"] }],
    };
    expect(() => renderVmDiagram("seq", JSON.stringify(spec))).toThrow(
      /unknown participant "zz"/
    );
  });

  it("builds at most a bounded number of elements for a block at the limit", () => {
    const max = LIMITS.units;
    const counts: Record<string, number> = {};
    const count = (
      name: string,
      language: "flow" | "seq" | "lane",
      spec: object
    ) => {
      counts[name] = render(language, spec).querySelectorAll("*").length;
    };
    count("flow", "flow", {
      nodes: Array.from({ length: 100 }, (_, i) => ({
        id: `n${i}`,
        label: "L",
        sub: "s",
        row: i,
        col: 0,
      })),
      edges: Array.from({ length: 99 }, (_, i) => ({
        from: `n${i}`,
        to: `n${i + 1}`,
        label: "e",
      })),
    });
    count("seq", "seq", {
      participants: [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ],
      steps: [0, 1].map(() => ({
        alt: "x",
        steps: Array.from({ length: (max - 2 - 4) / 2 - 1 }, () => ({
          msg: ["a", "b"],
          label: "m",
        })),
      })),
    });
    count("seqNote", "seq", {
      participants: [{ id: "a", label: "A" }],
      steps: Array.from({ length: 198 }, () => ({ note: ["a"], lines: ["x"] })),
    });
    count("lane", "lane", {
      axis: { kind: "category", cols: ["a"] },
      lanes: Array.from({ length: 60 }, () => ({
        label: "L",
        sub: "s",
        segments: [{ col: 0, label: "s", sub: "t" }],
      })),
    });
    // Measured: about 1200 to 1700 elements for a block at the limit.
    expect(Math.max(...Object.values(counts))).toBeLessThan(2500);
  });

  it("keeps the worst spec within the limits below 2500 elements", () => {
    const text = (n: number) => "가".repeat(n);
    const makers: Record<
      string,
      (n: number, t: string, font: number) => object
    > = {
      flow: (n, t, font) => ({
        font,
        nodes: Array.from({ length: n }, (_, i) => ({
          id: `n${i}`,
          label: t,
          sub: t,
          row: i,
          col: 0,
        })),
      }),
      seq: (n, t) => ({
        participants: Array.from({ length: n }, (_, i) => ({
          id: `p${i}`,
          label: t,
        })),
        steps: [],
      }),
      lane: (n, t, font) => ({
        font,
        axis: { kind: "category", cols: ["a"] },
        lanes: Array.from({ length: n }, () => ({
          label: t,
          sub: t,
          segments: [{ col: 0, label: t, sub: t }],
        })),
      }),
      linearLane: (n, t, font) => ({
        font,
        axis: { kind: "linear", max: 100 },
        lanes: Array.from({ length: n }, () => ({
          label: t,
          sub: t,
          segments: [{ start: 0, end: 5, label: t, sub: t }],
        })),
      }),
    };
    let worst = 0;
    for (const [name, make] of Object.entries(makers)) {
      const language = name === "linearLane" ? "lane" : (name as "flow");
      for (const font of [0.5, 1, 3]) {
        for (const length of [1, 10, 60, 200, 600]) {
          // The largest block the limits let through for this text.
          let accepted = 0;
          for (let low = 1, high = LIMITS.items; low <= high;) {
            const mid = (low + high) >> 1;
            try {
              parseSpec(
                language,
                JSON.stringify(make(mid, text(length), font))
              );
              accepted = mid;
              low = mid + 1;
            } catch {
              high = mid - 1;
            }
          }
          if (accepted) {
            const count = render(
              language,
              make(accepted, text(length), font)
            ).querySelectorAll("*").length;
            worst = Math.max(worst, count);
          }
        }
      }
    }
    expect(worst).toBeLessThan(2500);
  });

  it("rejects a spec that folds into too many lines", () => {
    const spec = {
      font: 3,
      axis: { kind: "category", cols: ["a"] },
      lanes: Array.from({ length: 106 }, () => ({ label: "가".repeat(600) })),
    };
    expect(() => renderVmDiagram("lane", JSON.stringify(spec))).toThrow(
      /too much/
    );
  });

  it("accepts words like NaN in captions, ids and labels", () => {
    expect(
      render("flow", {
        caption: "NaN 값 처리 흐름",
        nodes: [
          { id: "undefinedCheck", label: "Infinity scroll" },
          { id: "plain", label: "x" },
        ],
      }).querySelector("svg")
    ).not.toBeNull();
    expect(
      render("seq", {
        caption: "undefined 응답 추적",
        participants: [{ id: "a" }, { id: "b" }],
        steps: [{ msg: ["a", "b"], label: "NaN" }],
      }).querySelector("svg")
    ).not.toBeNull();
    expect(
      render("lane", {
        caption: "NaN guard",
        axis: { kind: "category", cols: ["Infinity"] },
        lanes: [{ label: "undefined", segments: [{ col: 0, label: "NaN" }] }],
      }).querySelector("svg")
    ).not.toBeNull();
  });

  it("still rejects a drawing whose coordinates are not finite", () => {
    // Without participants the engine takes the maximum of an empty list.
    expect(() =>
      renderVmDiagram("seq", JSON.stringify({ participants: [], steps: [] }))
    ).toThrow(/invalid size/);
  });

  it("accepts a kind that spells NaN, undefined or Infinity", () => {
    expect(
      render("lane", {
        axis: { kind: "linear", max: 10 },
        lanes: [
          {
            label: "x",
            segments: [
              { start: 0, end: 4, kind: "undefined", style: "hatch" },
              { start: 4, end: 8, kind: "Infinity" },
            ],
          },
        ],
        markers: [{ at: 5, kind: "NaN" }],
      }).querySelector("svg")
    ).not.toBeNull();
  });

  it("stops a drawing with more elements than a block may have", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    for (let i = 0; i < 20; i++) {
      svg.append(document.createElementNS("http://www.w3.org/2000/svg", "g"));
    }
    expect(() => checkGeometry("flow", svg, 20)).toThrow(/too much/);
    expect(() => checkGeometry("flow", svg, 21)).not.toThrow();
  });

  it("draws a linear lane with a large axis", () => {
    expect(
      render("lane", {
        axis: { kind: "linear", max: 259567096, unit: "Ki" },
        lanes: [{ label: "x", segments: [{ start: 0, end: 259567096 }] }],
      }).querySelector("svg")
    ).not.toBeNull();
  });
});

describe("scroller label", () => {
  it("does not split a character at the 80 character boundary", () => {
    const caption = "가".repeat(79) + "😀" + "끝";
    const el = renderVmDiagram(
      "flow",
      JSON.stringify({ caption, nodes: [{ id: "a", label: "A" }] })
    );
    const label = el.querySelector(".vm-scroll")?.getAttribute("aria-label");
    expect(label).toBe("가".repeat(79) + "😀");
  });
});
