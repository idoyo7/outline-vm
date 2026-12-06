import { renderVmDiagram } from "./render";

const render = (
  language: Parameters<typeof renderVmDiagram>[1],
  spec: object
) => {
  const element = document.createElement("div");
  renderVmDiagram(element, language, JSON.stringify(spec));
  return element;
};

describe("renderVmDiagram", () => {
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
      steps: [{ from: "a", to: "b", label: "hi" }],
    });
    expect(seq.querySelector("svg.seq-svg")).not.toBeNull();

    const lane = render("lane", {
      axis: { kind: "category" },
      lanes: [{ label: "L", segments: [{ start: 0, end: 1, label: "s" }] }],
    });
    expect(lane.querySelector("svg.lane-svg")).not.toBeNull();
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

  it("throws on an invalid spec and leaves the element alone", () => {
    const element = document.createElement("div");
    element.textContent = "previous";
    expect(() => renderVmDiagram(element, "flow", "{}")).toThrow();
    expect(element.textContent).toBe("previous");
  });
});
