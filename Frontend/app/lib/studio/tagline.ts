/**
 * The headline in two lines of similar length, each rising within its own
 * mask. Split at the word boundary nearest the middle.
 */
export function taglineLines(tagline: string): string[] {
  const words = tagline.trim().split(/\s+/);
  if (words.length < 2) return [tagline.trim()];
  let best = 1;
  let bestGap = Infinity;
  for (let cut = 1; cut < words.length; cut += 1) {
    const gap = Math.abs(words.slice(0, cut).join(" ").length - words.slice(cut).join(" ").length);
    if (gap < bestGap) {
      best = cut;
      bestGap = gap;
    }
  }
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}
