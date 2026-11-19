/**
 * The editorial grid shared by the homepage and the projects index: a wide
 * landscape, then a narrow portrait set lower; a narrow portrait, then a wide
 * landscape set lower. On phones every card is full width, in the same order.
 */
export const EDITORIAL_GRID = [
  { item: "md:col-span-7", shape: "landscape", sizes: "(min-width: 48rem) 56vw, 100vw" },
  {
    item: "md:col-span-4 md:col-start-9 md:mt-40",
    shape: "portrait",
    sizes: "(min-width: 48rem) 32vw, 100vw",
  },
  {
    item: "md:col-span-4 md:col-start-2",
    shape: "portrait",
    sizes: "(min-width: 48rem) 32vw, 100vw",
  },
  {
    item: "md:col-span-6 md:col-start-7 md:mt-28",
    shape: "landscape",
    sizes: "(min-width: 48rem) 48vw, 100vw",
  },
] as const;

export function gridCell(index: number): (typeof EDITORIAL_GRID)[number] {
  return EDITORIAL_GRID[index % EDITORIAL_GRID.length] ?? EDITORIAL_GRID[0];
}
