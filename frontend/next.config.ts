import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  // Hide the on-screen dev indicator ("Cache disabled", etc.) in development.
  devIndicators: false,
  // Proxy OCR calls to the backend app so the browser stays same-origin
  // (no CORS, backend URL never exposed to the client).
  async rewrites() {
    const backend = process.env.EXTRACTION_API_URL ?? "http://localhost:3001";
    return [{ source: "/api/ocr", destination: `${backend}/api/ocr` }];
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
