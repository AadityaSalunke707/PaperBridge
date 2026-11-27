import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Allow phone testing through Cloudflare quick tunnels (dev only).
  allowedDevOrigins: ["*.trycloudflare.com"],
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  // Hide the on-screen dev indicator ("Cache disabled", etc.) in development.
  devIndicators: false,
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
