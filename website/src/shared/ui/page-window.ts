/** First, last and the neighbours of the current page, with gaps between. */
export function pageWindow(page: number, pageCount: number): (number | 'gap')[] {
  const shown = [...new Set([1, page - 1, page, page + 1, pageCount])]
    .filter((n) => n >= 1 && n <= pageCount)
    .sort((a, b) => a - b);
  return shown.flatMap((n, i) => {
    const previous = shown[i - 1];
    return previous !== undefined && n - previous > 1 ? (['gap', n] as const) : [n];
  });
}
