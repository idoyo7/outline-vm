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

  describe("hover tip", () => {
    const hover = (spec: object) => {
      const lane = render("lane", spec);
      const tips = lane.querySelectorAll("g.lane-tip");
      expect(tips).toHaveLength(1);
      const tip = tips[0] as SVGGElement;
      expect(tip.style.display).toBe("none");
      expect(tip.parentElement?.lastElementChild).toBe(tip);
      const segs = Array.from(lane.querySelectorAll("g.lane-seg"));
      const svg = lane.querySelector("svg") as SVGElement;
      const vb = (svg.getAttribute("viewBox") as string).split(" ").map(Number);
      const over = (i: number) => {
        segs[i].dispatchEvent(new MouseEvent("mouseenter"));
        const visible = tip.style.display !== "none";
        const title = tip.querySelector(".lane-tip-title")?.textContent;
        const items = Array.from(tip.querySelectorAll(".lane-tip-item")).map(
          (t) => ({
            text: t.textContent,
            on: t.classList.contains("is-on"),
          })
        );
        const marks = tip.querySelectorAll(".lane-tip-mark").length;
        const box = tip.querySelector("rect.lane-tip-bg") as SVGRectElement;
        const [x, y, w, h] = ["x", "y", "width", "height"].map((k) =>
          Number(box.getAttribute(k))
        );
        expect([x, y, w, h].every(Number.isFinite)).toBe(true);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x + w).toBeLessThanOrEqual(vb[2] + 1e-6);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y + h).toBeLessThanOrEqual(vb[3] + 1e-6);
        const aria = segs[i].getAttribute("aria-label");
        segs[i].dispatchEvent(new MouseEvent("mouseleave"));
        expect(tip.style.display).toBe("none");
        return { visible, title, items, marks, aria, y };
      };
      return { over };
    };
    const linear = (segments: object[], unit = "", max = 100, extra = {}) => ({
      axis: { kind: "linear", max, unit },
      lanes: [{ label: "R", segments }],
      ...extra,
    });
    const texts = (r: { items: { text: string | null }[] }) =>
      r.items.map((i) => i.text);

    it("lists every segment of a two segment lane and marks the hovered one", () => {
      const { over } = hover({
        axis: { kind: "linear", max: 10, unit: "k" },
        lanes: [
          {
            label: "Vector",
            segments: [
              { start: 0, end: 2.889 },
              { start: 2.889, end: 4.485, style: "hatch" },
            ],
          },
        ],
      });
      const second = over(1);
      expect(second.visible).toBe(true);
      expect(second.title).toBe("Vector");
      expect(texts(second)).toEqual(["2.889k", "2.889~4.485k (+1.596k)"]);
      expect(second.items.map((i) => i.on)).toEqual([false, true]);
      expect(second.marks).toBe(1);
      expect(second.aria).toBe("Vector, 2.889~4.485k (+1.596k)");
      expect(over(0).items.map((i) => i.on)).toEqual([true, false]);
    });

    it("writes the width with a word when the segments are apart", () => {
      const { over } = hover(
        linear(
          [
            { start: 0, end: 9.4 },
            { start: 10.5, end: 20.7 },
          ],
          "초"
        )
      );
      expect(texts(over(1))).toEqual(["9.4초", "10.5~20.7초 (폭 10.2초)"]);
    });

    it("drops numbers the label or sub already states from the value", () => {
      // [label, sub, start, end, follows a segment, unit, expected]
      const rows: [string, string, number, number, boolean, string, string][] =
        [
          ["98%", "", 0, 98, false, "%", "98%"],
          ["$1,906", "", 0, 1.906, false, "k", "$1,906"],
          [
            "21,831",
            "베어메탈의 28%",
            0,
            21.831,
            false,
            "k IOPS",
            "21,831 · 베어메탈의 28%",
          ],
          ["21.39µs", "", 0, 0.02139, false, "ms", "21.39µs"],
          ["S3 갈래", "", 0, 12.3, false, "GiB", "S3 갈래 · 12.3GiB"],
          ["약 6~13%", "", 6, 13, false, "%", "약 6~13% · 폭 7%"],
          ["곳당 100%", "", 100, 200, true, "%", "곳당 100% · 100~200%"],
          ["33%", "", 33.33, 66.67, true, "%", "33% · 33.33~66.67% (+33.34%)"],
          ["1", "", 2, 3, true, "", "1 · 2~3"],
          ["", "", 2.889, 4.485, true, "k", "2.889~4.485k (+1.596k)"],
          ["", "", 0, 195.94176, false, "ms", "195.94176ms"],
          // Known limit: a label that is an ordinal equal to the value loses the value.
          ["3단계", "", 0, 3, false, "분", "3단계"],
          ["999,999", "", 0, 1000000, false, "건", "999,999 · 1,000,000건"],
          ["전주 대비 -5%", "", 0, 5, false, "%", "전주 대비 -5%"],
          ["기준 1e3", "", 0, 3, false, "ms", "기준 1e3 · 3ms"],
          ["옵션 1,2", "", 0, 12, false, "ms", "옵션 1,2 · 12ms"],
          ["", "", 1e-12, 2e-12, false, "초", "1e-12~2e-12초 (폭 1e-12초)"],
          ["옵션 1,2345", "", 0, 1234, false, "ms", "옵션 1,2345 · 1,234ms"],
          ["기준 .5e2", "", 0, 500, false, "ms", "기준 .5e2 · 500ms"],
          [
            "999,999,999",
            "",
            0,
            1000000000,
            false,
            "건",
            "999,999,999 · 1,000,000,000건",
          ],
          ["기준 .5", "", 0, 5, false, "ms", "기준 .5 · 5ms"],
          [
            "nvidia.com/mig-1g.10gb 7개",
            "",
            0,
            10,
            false,
            "GB",
            "nvidia.com/mig-1g.10gb 7개",
          ],
          [
            "",
            "",
            1e-101,
            2e-101,
            false,
            "초",
            "1e-101~2e-101초 (폭 1e-101초)",
          ],
        ];
      rows.forEach(([label, sub, start, end, follows, unit, expected]) => {
        const segments = [
          ...(follows ? [{ start: 0, end: start }] : []),
          {
            start,
            end,
            ...(label ? { label } : {}),
            ...(sub ? { sub } : {}),
          },
        ];
        const { over } = hover(linear(segments, unit, Math.max(1000, end)));
        const items = texts(over(segments.length - 1));
        expect(items[items.length - 1]).toBe(expected);
      });
    });

    it("shows one line for nine or more segments and for a given tip", () => {
      const nine = Array.from({ length: 9 }, (_, i) => ({
        start: i * 10,
        end: i * 10 + 5,
        ...(i === 4 ? { tip: "직접 쓴 문구" } : {}),
      }));
      const { over } = hover(linear(nine));
      expect(over(0).items).toHaveLength(1);
      expect(over(0).marks).toBe(0);
      expect(texts(over(4))).toEqual(["직접 쓴 문구"]);
      const few = hover(
        linear([
          { start: 0, end: 5 },
          { start: 10, end: 15, tip: "대체" },
        ])
      );
      expect(texts(few.over(1))).toEqual(["5", "대체"]);
    });

    it("cuts a 600 character tip and keeps the box inside the drawing", () => {
      const { over } = hover(
        linear([{ start: 0, end: 5, tip: "가".repeat(600) }])
      );
      const r = over(0);
      expect(r.items[0].text?.endsWith("…")).toBe(true);
      expect((r.items[0].text as string).length).toBeLessThan(600);
    });

    it("keeps the box inside a one lane drawing", () => {
      const { over } = hover(
        linear([
          { start: 0, end: 20, label: "a" },
          { start: 20, end: 40, label: "b" },
          { start: 40, end: 60, label: "c" },
        ])
      );
      expect(over(1).items).toHaveLength(3);
    });

    it("lists the columns of a category lane", () => {
      const { over } = hover({
        axis: { kind: "category", cols: ["가", "나", "다"] },
        lanes: [
          {
            label: "L2z",
            segments: [
              { col: 0, label: "a" },
              { col: 1, w: 2, label: "b", sub: "s" },
            ],
          },
        ],
      });
      expect(texts(over(1))).toEqual(["가 · a", "나 ~ 다 · b · s"]);
    });

    it("does not call a gap a continuation", () => {
      const { over } = hover(
        linear(
          [
            { start: 0, end: 0.0001 },
            { start: 0.0001000005, end: 0.0002 },
          ],
          "",
          1
        )
      );
      expect(texts(over(1))[1]).toMatch(/\(폭 /);
    });

    it("keeps the box inside a one lane drawing of 5 to 8 segments", () => {
      for (const n of [5, 6, 7, 8]) {
        const { over } = hover(
          linear(
            Array.from({ length: n }, (_, i) => ({
              start: i * 10,
              end: i * 10 + 8,
              label: `s${i}`,
            }))
          )
        );
        for (let i = 0; i < n; i++) {
          expect(
            texts(over(i)).includes(`s${i} · 8`) || texts(over(i)).length === 1
          ).toBe(true);
        }
      }
      const big = hover(
        linear(
          [
            { start: 0, end: 40, label: "a" },
            { start: 40, end: 90, label: "b" },
          ],
          "",
          100,
          { font: 3 }
        )
      );
      big.over(0);
      big.over(1);
    });

    // Mocks the measuring APIs jsdom lacks, with a per-character width model.
    const withMeasure = (
      width: (ch: string) => number,
      run: (rightEdges: () => number[], viewBoxWidth: () => number) => void,
      lane: HTMLElement
    ) => {
      const proto = SVGElement.prototype as unknown as Record<string, unknown>;
      const size = (e: Element) =>
        Number(
          /font-size:([\d.]+)px/.exec(
            (e.closest("text") ?? e).getAttribute("style") ?? ""
          )?.[1] ?? 12
        );
      const length = (e: Element) =>
        Array.from(e.textContent ?? "").reduce((a, c) => a + width(c), 0) *
        size(e);
      proto.getComputedTextLength = function (this: Element) {
        return length(this);
      };
      proto.getBBox = function (this: Element) {
        const spans = Array.from(this.querySelectorAll("tspan"));
        const xs = spans.map((t) => Number(t.getAttribute("x")));
        const min = Math.min(...xs);
        const max = Math.max(...spans.map((t, i) => xs[i] + length(t)));
        return { x: min, y: 0, width: max - min, height: 30 };
      };
      try {
        run(
          () =>
            Array.from(lane.querySelectorAll("g.lane-tip tspan")).map(
              (t) => Number(t.getAttribute("x")) + length(t)
            ),
          () =>
            Number(
              lane.querySelector("svg")?.getAttribute("viewBox")?.split(" ")[2]
            )
        );
      } finally {
        delete proto.getBBox;
        delete proto.getComputedTextLength;
      }
    };
    const enter = (lane: HTMLElement) =>
      lane
        .querySelector("g.lane-seg")
        ?.dispatchEvent(new MouseEvent("mouseenter"));

    it("keeps the text inside the drawing when measured text is wider than estimated", () => {
      const cases: [string, (ch: string) => number][] = [
        ["W".repeat(600), () => 1120 / 600 / 12],
        [
          "W".repeat(67) + "i".repeat(533),
          (ch) => (ch === "W" || ch === "…" ? 1 : ch === "i" ? 0.25 : 0.5),
        ],
      ];
      for (const [tip, width] of cases) {
        const lane = render("lane", linear([{ start: 0, end: 5, tip }]));
        withMeasure(
          width,
          (edges, vw) => {
            enter(lane);
            const text = lane.querySelector("tspan.is-on")?.textContent;
            expect(text?.endsWith("…")).toBe(true);
            edges().forEach((edge) => expect(edge).toBeLessThanOrEqual(vw()));
          },
          lane
        );
      }
    });

    it("names an unnamed column", () => {
      const { over } = hover({
        axis: { kind: "category", cols: ["", "나"] },
        lanes: [{ label: "L", segments: [{ col: 0 }, { col: 1 }] }],
      });
      const first = over(0);
      expect(texts(first)).toEqual(["1번 열", "나"]);
      expect(first.items.map((i) => i.on)).toEqual([true, false]);
    });

    it("lets an empty bar take the pointer without the stylesheet", () => {
      const lane = render(
        "lane",
        linear([
          { start: 0, end: 5, empty: true },
          { start: 5, end: 9 },
        ])
      );
      expect(
        lane.querySelector("rect.is-empty")?.getAttribute("pointer-events")
      ).toBe("all");
      expect(
        lane.querySelector("rect.is-solid")?.getAttribute("pointer-events")
      ).toBeNull();
    });

    it("says 없음 for an empty category segment without a label", () => {
      const { over } = hover({
        axis: { kind: "category", cols: ["가", "나"] },
        lanes: [
          {
            label: "L",
            segments: [
              { col: 0, label: "a" },
              { col: 1, empty: true },
            ],
          },
        ],
      });
      expect(texts(over(1))).toEqual(["가 · a", "나 · 없음"]);
    });

    it("gives the box a readable default without the stylesheet", () => {
      const lane = render(
        "lane",
        linear([
          { start: 0, end: 5 },
          { start: 5, end: 9 },
        ])
      );
      const attr = (sel: string, name: string) =>
        lane.querySelector(sel)?.getAttribute(name);
      expect(attr("rect.lane-tip-bg", "fill")).toBe("#1f1f1f");
      expect(attr("text.lane-tip-text", "fill")).toBe("#ffffff");
      lane
        .querySelectorAll("g.lane-seg")[1]
        .dispatchEvent(new MouseEvent("mouseenter"));
      expect(attr("tspan.lane-tip-title", "font-weight")).toBe("700");
      expect(attr("tspan.is-on", "font-weight")).toBe("700");
      expect(attr("tspan.lane-tip-mark", "font-weight")).toBe("700");
    });

    it("writes numbers as given, with thousands separators", () => {
      const small = hover(linear([{ start: 0, end: 0.0004 }], "", 1));
      expect(texts(small.over(0))).toEqual(["0.0004"]);
      const big = hover(linear([{ start: 0, end: 1234567.891 }], "", 2e6));
      expect(texts(big.over(0))).toEqual(["1,234,567.891"]);
      const width = hover(
        linear(
          [
            { start: 0, end: 12.16 },
            { start: 12.16, end: 12.5 },
          ],
          "",
          20
        )
      );
      expect(texts(width.over(1))[1]).toBe("12.16~12.5 (+0.34)");
    });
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
