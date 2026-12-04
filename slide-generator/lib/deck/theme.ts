// Colors and fonts for every output format, set once. The PPTX uses them now;
// the Marp CSS can be made from the same values.
export const THEME = {
  font: "Arial",
  colors: {
    background: "FFFFFF",
    title: "1F2937",
    text: "374151",
    accent: "2563EB",
    muted: "6B7280",
  },
  // Font sizes in points, largest first; the largest that fits is used.
  sizes: {
    title: [32, 28, 24, 20],
    body: [24, 22, 20, 18, 16, 14, 12],
    sources: 11,
    pageNumber: 10,
  },
} as const;
