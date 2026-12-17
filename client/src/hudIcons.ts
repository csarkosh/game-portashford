/** Line art shared by the town HUD and the standalone games. */
export function lineIconOf(paths: readonly string[]): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.6");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("stroke-linecap", "round");
  for (const d of paths) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

export function postureIcons() {
  const crouch = lineIconOf(["M15 5a2 2 0 1 1 4 0 2 2 0 1 1-4 0", "M14 8l-7 5 8 1-3 6h4", "M12 10l4 2 5-1", "M7 13l2 5H4"]);
  const prone = lineIconOf(["M17 10a2 2 0 1 1 4 0 2 2 0 1 1-4 0", "M2 16l5-2 5 1 3-3 2 4h5", "M3 19h18"]);
  return { crouch, prone };
}
