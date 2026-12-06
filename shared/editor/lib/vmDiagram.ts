/**
 * Code block languages that are drawn as diagrams by the VM fork. The block
 * body is a JSON spec, rendered in the browser the same way as Mermaid.
 */
export const VM_DIAGRAM_LANGUAGES = [
  "flow",
  "seq",
  "lane",
  "kpis",
  "badge",
  "bar",
] as const;

export type VmDiagramLanguage = (typeof VM_DIAGRAM_LANGUAGES)[number];

/**
 * Draws a spec into a new, detached element and returns it, so that the caller
 * can drop a result that is out of date instead of it overwriting a newer one.
 * Throws if the spec is invalid, the message is shown to the author in place
 * of the diagram.
 */
export type VmRenderer = (
  language: VmDiagramLanguage,
  text: string
) => HTMLElement | Promise<HTMLElement>;

let renderer: VmRenderer | undefined;

/**
 * Whether the language is one of the VM diagram languages.
 *
 * @param language the code block language attribute.
 * @returns true if blocks of this language are drawn as diagrams.
 */
export function isVmDiagramLanguage(
  language: unknown
): language is VmDiagramLanguage {
  return (
    typeof language === "string" &&
    (VM_DIAGRAM_LANGUAGES as readonly string[]).includes(language)
  );
}

/**
 * Registers the browser-only renderer. The server never registers one, so VM
 * diagram blocks stay plain code there.
 *
 * @param fn the renderer.
 */
export function setVmRenderer(fn: VmRenderer | undefined) {
  renderer = fn;
}

/**
 * @returns the registered renderer, if any.
 */
export function getVmRenderer(): VmRenderer | undefined {
  return renderer;
}
