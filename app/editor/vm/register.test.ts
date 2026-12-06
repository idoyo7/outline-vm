import { getVmRenderer } from "@shared/editor/lib/vmDiagram";
import * as render from "./render";
import "./index";

describe("vm renderer registration", () => {
  it("draws only the latest of the requests that wait for the chunk", async () => {
    const figure = document.createElement("figure");
    const draw = vi.spyOn(render, "renderVmDiagram").mockReturnValue(figure);
    const renderer = getVmRenderer()!;
    let latest = -1;
    // All three are asked for before the chunk import settles.
    const requests = ["a", "ab", "abc"].map((text, i) => {
      latest = i;
      return renderer("flow", text, () => i === latest);
    });
    const results = await Promise.all(requests.map((r) => Promise.resolve(r)));

    expect(draw).toHaveBeenCalledTimes(1);
    expect(draw).toHaveBeenCalledWith("flow", "abc");
    expect(results).toEqual([undefined, undefined, figure]);
  });
});
