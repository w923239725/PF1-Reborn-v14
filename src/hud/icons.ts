// Single-stroke glyphs in a shared 24-unit grid. Paths never come from documents.
const paths:Record<string,string>={
  standard:"M12 2 22 12 12 22 2 12Z M12 8 16 12 12 16 8 12Z",
  move:"M3 5 10 12 3 19 M12 5 19 12 12 19",
  swift:"M14 2 4 14H11L10 22 20 9H13Z",
  step:"M4 19H10V13H16V7H21 M3 5H10V10",
  aoo:"M12 2V8M12 16V22M2 12H8M16 12H22 M4 8 8 4M16 4 20 8M4 16 8 20M16 20 20 16",
  strike:"M5 18 17 6 21 3 19 9 8 20 M3 12 12 21 M3 21 7 17",
  full:"M3 3 8 5 21 20M21 3 16 5 3 20M3 14 10 21M14 21 21 14",
  scheme:"M4 7 9 2 14 7 9 12Z M10 16 15 11 20 16 15 21Z",
  ranged:"M4 3Q22 2 21 20L4 3M3 21 18 6 M11 6H18V13",
  spells:"M12 2 14 9 22 12 14 15 12 22 10 15 2 12 10 9Z M4 4 6 6 M18 18 20 20",
  items:"M8 3H16M10 3V9L4 16Q3 21 8 21H16Q21 21 20 16L14 9V3M7 14Q12 11 17 14",
  ability:"M12 21C1 18 4 9 8 6L10 12Q15 9 12 2C23 9 22 19 12 21Z",
  power:"M5 7 13 3 21 9 16 14 10 9 5 12Z M13 12 6 21 3 18 10 10",
  aim:"M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 1V8M12 16V23M1 12H8M16 12H23",
  expertise:"M3 19 9 6 12 3 15 6 21 19 12 15Z M12 3V21",
  defensive:"M12 2 21 6V11Q21 18 12 22Q3 18 3 11V6Z M12 6V18",
  pool:"M12 3C10 8 5 11 5 15A7 7 0 0 0 19 15C19 11 14 8 12 3ZM9 15Q9 18 12 18",
  next:"M5 4 16 12 5 20Z M20 4V20",delay:"M5 3H19M5 21H19M7 3V7L17 17V21M17 3V7L7 17V21",
  ready:"M5 21V3M5 4Q10 1 14 4T21 4L19 10Q15 13 11 10T5 10",
  undo:"M9 4 3 10 9 16 M4 10H14Q21 10 21 16V20",check:"M3 12 9 18 21 5",
  more:"M4 6H20 M4 12H20 M4 18H20",fold:"M5 9 12 16 19 9",expand:"M5 15 12 8 19 15",
  previous:"M15 5 8 12 15 19",nextPage:"M9 5 16 12 9 19"
};
export function glyph(key:string) {
  const ns="http://www.w3.org/2000/svg";
  const svg=document.createElementNS(ns,"svg"),path=document.createElementNS(ns,"path");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("aria-hidden","true");
  path.setAttribute("d",paths[key]??paths.standard);
  svg.append(path);
  return svg;
}
