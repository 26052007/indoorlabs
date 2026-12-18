import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Fully static site: everything (including the 8086 emulator) runs in the
  // browser, so Cloudflare Pages can serve the `out/` folder as-is.
  output: "export",
  images: { unoptimized: true },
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
