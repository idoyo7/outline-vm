/**
 * The description boxes of the ```svg block: a <title> directly inside a shape,
 * group or text element describes that element. The box is built by the
 * renderer and holds the author's text as text only.
 */
import { HEADER_HEIGHT } from "@shared/constants";
import { getEventTargetElement } from "@shared/editor/lib/eventTarget";
import { LIMITS } from "./spec";

/** Elements whose <title> child is shown as a description. */
const TARGETS = new Set([
  "g",
  "text",
  "rect",
  "circle",
  "ellipse",
  "line",
  "path",
  "polyline",
  "polygon",
]);
/** Their content is not drawn where it is written. */
const HIDDEN = new Set([
  "marker",
  "clipPath",
  "defs",
  "linearGradient",
  "radialGradient",
]);
/** Space between the element and its box. */
const GAP = 8;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Places the box centered above the target, or below it where there is no room
 * above. It stays inside the figure horizontally and inside the visible range
 * vertically, over the target where neither side has room. All values are
 * relative to the figure.
 *
 * @param target the described element.
 * @param tip the size of the box.
 * @param figureWidth the width of the figure.
 * @param bounds the vertical range that is visible.
 * @returns the position of the box.
 */
export function placeTip(
  target: Box,
  tip: { width: number; height: number },
  figureWidth: number,
  bounds: { top: number; bottom: number }
) {
  const center = target.left + target.width / 2 - tip.width / 2;
  const left = Math.max(0, Math.min(center, figureWidth - tip.width));
  const above = target.top - GAP - tip.height;
  const below = target.top + target.height + GAP;
  // Where neither side has room, the larger one cuts off less.
  const fitsAbove =
    above >= bounds.top ||
    (below + tip.height > bounds.bottom &&
      target.top - bounds.top > bounds.bottom - (target.top + target.height));
  const top = fitsAbove ? above : below;
  // A box taller than the visible range shows its first lines.
  return {
    left,
    top: Math.max(bounds.top, Math.min(top, bounds.bottom - tip.height)),
  };
}

/** The part of the window that no header or clipping ancestor covers. */
function visibleBounds(figure: Element) {
  let top = HEADER_HEIGHT;
  let bottom = window.innerHeight;
  for (
    let node = figure.parentElement;
    node && node !== document.body;
    node = node.parentElement
  ) {
    const overflow = window.getComputedStyle(node).overflowY;
    if (overflow && overflow !== "visible") {
      const rect = node.getBoundingClientRect();
      top = Math.max(top, rect.top);
      bottom = Math.min(bottom, rect.bottom);
    }
  }
  return { top, bottom };
}

/** The lines of every described element, whose <title> is taken out. */
function takeDescriptions(svg: Element) {
  const found = new Map<Element, string[]>();
  for (const element of Array.from(svg.querySelectorAll("*"))) {
    if (!TARGETS.has(element.localName)) {
      continue;
    }
    let ancestor = element.parentElement;
    while (ancestor && !HIDDEN.has(ancestor.localName)) {
      ancestor = ancestor.parentElement;
    }
    const titles = Array.from(element.children).filter(
      (child) => child.localName === "title"
    );
    const lines = (titles[0]?.textContent ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (ancestor || !lines.length) {
      continue;
    }
    if (lines.join("\n").length > LIMITS.str) {
      throw new Error(`svg: a description is longer than ${LIMITS.str}`);
    }
    titles.forEach((title) => title.remove());
    found.set(element, lines);
  }
  return found;
}

/** Shows the box of one drawing while an element is pointed at or focused. */
function listen(figure: HTMLElement, descriptions: Map<Element, string[]>) {
  const svg = figure.querySelector("svg") as SVGSVGElement;
  const scroll = svg.parentElement as HTMLElement;
  let tip: HTMLElement | undefined;
  let current: Element | undefined;
  let scrollLeft = 0;
  let pointer = "";
  let openAtPress: Element | undefined;
  // Escape keeps the box of the focused element closed until focus moves.
  let dismissed = false;
  // Made when a box opens: drawing must work without a MutationObserver.
  let observer: MutationObserver | undefined;

  const described = (event: Event) =>
    getEventTargetElement(event)?.closest("[data-vm-tip]") ?? undefined;

  const close = () => {
    if (!tip) {
      return;
    }
    current?.removeAttribute("data-vm-tip-open");
    current = undefined;
    tip.remove();
    tip = undefined;
    observer?.disconnect();
    document.removeEventListener("pointerdown", onOutside, true);
    document.removeEventListener("keydown", onKey, true);
  };
  const onOutside = (event: Event) => {
    if (!svg.contains(event.target as Node) || !described(event)) {
      close();
    }
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      dismissed = true;
      close();
    }
  };

  const open = (element: Element) => {
    if (element === current || !figure.isConnected) {
      return;
    }
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "vm-svg-tip";
      // The element carries the same text as its accessible name.
      tip.setAttribute("aria-hidden", "true");
      figure.append(tip);
      observer = new MutationObserver(() => {
        if (!figure.isConnected) {
          close();
        }
      });
      observer.observe(document, { childList: true, subtree: true });
      document.addEventListener("pointerdown", onOutside, true);
      document.addEventListener("keydown", onKey, true);
    }
    current?.removeAttribute("data-vm-tip-open");
    current = element;
    element.setAttribute("data-vm-tip-open", "");
    // Focusing may have scrolled already: only later scrolling closes.
    scrollLeft = scroll.scrollLeft;

    tip.replaceChildren(
      ...(descriptions.get(element) ?? []).map((line, i) => {
        const row = document.createElement(i ? "div" : "strong");
        row.textContent = line;
        return row;
      })
    );
    // Measured at the left edge, where the width is not squeezed.
    tip.style.left = "0px";
    tip.style.top = "0px";
    const outer = figure.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    const bounds = visibleBounds(figure);
    const position = placeTip(
      {
        left: rect.left - outer.left,
        top: rect.top - outer.top,
        width: rect.width,
        height: rect.height,
      },
      tip.getBoundingClientRect(),
      outer.width,
      { top: bounds.top - outer.top, bottom: bounds.bottom - outer.top }
    );
    tip.style.left = `${position.left}px`;
    tip.style.top = `${position.top}px`;
  };

  // The mouse is on no described element: back to the focused one, if any.
  const unhover = () => {
    const focused = document.activeElement;
    if (
      !dismissed &&
      focused?.matches("[data-vm-tip]") &&
      svg.contains(focused)
    ) {
      open(focused);
    } else {
      close();
    }
  };

  svg.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse") {
      return;
    }
    const element = described(event);
    if (element) {
      open(element);
    } else {
      unhover();
    }
  });
  svg.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse") {
      unhover();
    }
  });
  // Touch and pen toggle on click, which a scrolling gesture does not fire.
  svg.addEventListener("pointerdown", (event) => {
    pointer = event.pointerType;
    openAtPress = current;
  });
  svg.addEventListener("click", (event) => {
    const element = described(event);
    if (!element || (pointer !== "touch" && pointer !== "pen")) {
      return;
    }
    if (element === openAtPress) {
      close();
    } else {
      open(element);
    }
  });
  // On the scroller: Chromium makes an SVG element with focus listeners a tab
  // stop of its own.
  scroll.addEventListener("focusin", (event) => {
    const element = described(event);
    if (element) {
      dismissed = false;
      open(element);
    }
  });
  scroll.addEventListener("focusout", (event) => {
    if (event.target === current) {
      close();
    }
  });
  // The editor takes Tab to keep focus inside it, which would trap focus on
  // the drawing: leave the browser to move it.
  scroll.addEventListener("keydown", (event) => {
    if (
      event.key === "Tab" &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey
    ) {
      event.stopPropagation();
    }
  });
  scroll.addEventListener("scroll", () => {
    if (scroll.scrollLeft !== scrollLeft) {
      close();
    }
  });
}

/**
 * Turns the <title> of shapes, groups and text into description boxes. A
 * drawing without any is left as it is.
 *
 * @param figure the figure holding the drawing in its scroller.
 * @throws if a description is too long.
 */
export function addTips(figure: HTMLElement) {
  const svg = figure.querySelector("svg") as SVGSVGElement;
  const descriptions = takeDescriptions(svg);
  if (!descriptions.size) {
    return;
  }
  let focusable = false;
  for (const [element, lines] of descriptions) {
    element.setAttribute("data-vm-tip", "");
    // Hidden from assistive technology: nothing there may take focus.
    if (!element.closest('[aria-hidden="true"]')) {
      element.setAttribute("tabindex", "0");
      element.setAttribute("aria-label", lines.join("\n"));
      focusable = true;
    }
  }
  // An img hides the names inside it from assistive technology.
  if (focusable) {
    svg.setAttribute("role", "group");
  }
  // The browser would show the title of the drawing over the boxes: keep it as
  // the name only.
  const title = Array.from(svg.children).find((n) => n.localName === "title");
  if (title) {
    const label = title.textContent?.trim();
    if (label && !svg.getAttribute("aria-label")?.trim()) {
      svg.setAttribute("aria-label", label);
    }
    title.remove();
  }
  listen(figure, descriptions);
}
