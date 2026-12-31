import { findDiagramBlocks } from "./fences";

const svg = '<svg viewBox="0 0 1 1"/>';

describe("findDiagramBlocks", () => {
  it.each([
    ["LF", `text\n\n\`\`\`svg\n${svg}\n\`\`\`\n`, 3],
    ["CRLF", `text\r\n\r\n\`\`\`svg\r\n${svg}\r\n\`\`\`\r\n`, 3],
    ["four backticks", `\`\`\`\`svg\n${svg}\n\`\`\`\`\n`, 1],
    ["tildes", `~~~svg\n${svg}\n~~~\n`, 1],
    ["a list", `- item\n\n  \`\`\`svg\n  ${svg}\n  \`\`\`\n`, 3],
    [
      "a lettered list",
      `a. item\n\n    \`\`\`svg\n    ${svg}\n    \`\`\`\n`,
      3,
    ],
    ["a quote", `> \`\`\`svg\n> ${svg}\n> \`\`\`\n`, 1],
    ["a notice", `:::info\n\`\`\`svg\n${svg}\n\`\`\`\n:::\n`, 2],
    ["an info string with more words", `\`\`\`svg x\n${svg}\n\`\`\``, 1],
    ["no closing fence", `\`\`\`svg\n${svg}`, 1],
  ])("finds a block in %s", (_name, markdown, line) => {
    expect(findDiagramBlocks(markdown)).toEqual([
      { language: "svg", text: svg, line },
    ]);
  });

  it("finds a block inside a table cell", () => {
    const markdown = `| a |\n| --- |\n| \`\`\`svg<br>${svg}<br>\`\`\` |\n`;
    expect(findDiagramBlocks(markdown)).toEqual([
      { language: "svg", text: svg, line: 3 },
    ]);
  });

  it("returns every diagram language in order, and nothing else", () => {
    const markdown =
      "```flow\n{}\n```\n\n```xml\n<svg/>\n```\n\n````md\n```svg\n```\n````\n\n```bar\n{}\n```\n";
    expect(
      findDiagramBlocks(markdown).map((b) => [b.language, b.line])
    ).toEqual([
      ["flow", 1],
      ["bar", 14],
    ]);
  });
});
