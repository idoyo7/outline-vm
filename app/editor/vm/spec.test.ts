import { LIMITS, parseSpec } from "./spec";

describe("parseSpec", () => {
  it("accepts a valid spec for each language", () => {
    expect(() =>
      parseSpec("flow", '{"nodes":[{"id":"a","label":"A","kind":"src"}]}'),
    ).not.toThrow();
    expect(() =>
      parseSpec("seq", '{"participants":[],"steps":[]}'),
    ).not.toThrow();
    expect(() =>
      parseSpec("lane", '{"axis":{"kind":"category"},"lanes":[]}'),
    ).not.toThrow();
    expect(() =>
      parseSpec("kpis", '{"items":[{"label":"a","value":"1","tone":"good"}]}'),
    ).not.toThrow();
    expect(() =>
      parseSpec("badge", '{"items":[{"text":"x","tone":"warn"}]}'),
    ).not.toThrow();
    expect(() =>
      parseSpec("bar", '{"rows":[{"label":"a","a":40}]}'),
    ).not.toThrow();
  });

  it("rejects text that is not a JSON object", () => {
    expect(() => parseSpec("flow", "{nodes")).toThrow(/Invalid JSON/);
    expect(() => parseSpec("flow", "[1]")).toThrow(/JSON object/);
  });

  it("rejects a missing required shape", () => {
    expect(() => parseSpec("flow", "{}")).toThrow(/nodes/);
    expect(() => parseSpec("bar", '{"rows":[{"label":"a"}]}')).toThrow(
      /numeric/,
    );
    expect(() =>
      parseSpec("kpis", '{"items":[{"label":"a","value":1}]}'),
    ).toThrow(/string/);
  });

  it("rejects values outside the allowed sets", () => {
    expect(() =>
      parseSpec("badge", '{"items":[{"text":"x","tone":"loud"}]}'),
    ).toThrow(/tone/);
    expect(() =>
      parseSpec("flow", '{"nodes":[{"id":"a"}],"edges":[{"w":9}]}'),
    ).toThrow(/w must/);
    expect(() =>
      parseSpec(
        "lane",
        '{"axis":{},"lanes":[{"segments":[{"kind":"x;background:url(//e)"}]}]}',
      ),
    ).toThrow(/identifier/);
  });

  it("rejects numbers that would stall the engine", () => {
    expect(() =>
      parseSpec("flow", '{"nodes":[{"id":"a","label":"A","row":1000000000}]}'),
    ).toThrow(/row/);
    expect(() =>
      parseSpec("flow", '{"nodes":[{"id":"a","col":"1e9"}]}'),
    ).toThrow(/col/);
    expect(() =>
      parseSpec("flow", '{"nodes":[{"id":"a","label":["x"]}]}'),
    ).toThrow(/label/);
    expect(() =>
      parseSpec("flow", '{"nodes":[{"id":"a"}],"font":1e-9}'),
    ).toThrow(/font/);
    expect(() => parseSpec("lane", '{"axis":{"max":1e12},"lanes":[]}')).toThrow(
      /max/,
    );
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
      /too large/,
    );
  });
});
