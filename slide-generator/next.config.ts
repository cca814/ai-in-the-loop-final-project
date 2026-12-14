import type { NextConfig } from "next";

// The ZIP export bundles Noto Sans TC, read from node_modules at run time, and
// the web slides read its @font-face rules from there too.
const FONT_CSS = [
  "./node_modules/@fontsource/noto-sans-tc/400.css",
  "./node_modules/@fontsource/noto-sans-tc/700.css",
];
const FONT_FILES = [
  ...FONT_CSS,
  "./node_modules/@fontsource/noto-sans-tc/files/*-400-normal.woff2",
  "./node_modules/@fontsource/noto-sans-tc/files/*-700-normal.woff2",
];

// The package has nine weights in woff and woff2 (about 70 MB); only the two
// above are used.
const UNUSED_FONT_FILES = [
  "./node_modules/@fontsource/noto-sans-tc/files/*.woff",
  "./node_modules/@fontsource/noto-sans-tc/files/*-{100,200,300,500,600,800,900}-normal.woff2",
  "./node_modules/@fontsource/noto-sans-tc/{100,200,300,500,600,800,900,index}.css",
  "./node_modules/@fontsource/noto-sans-tc/*-{100,200,300,400,500,600,700,800,900}.css",
  "./node_modules/@fontsource/noto-sans-tc/scss/**",
];

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: {
    "/api/projects/*/slide/export": FONT_FILES,
    "/slides/*": FONT_CSS,
  },
  outputFileTracingExcludes: {
    "/api/projects/*/slide/export": UNUSED_FONT_FILES,
    "/slides/*": UNUSED_FONT_FILES,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
