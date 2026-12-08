import type { NextConfig } from "next";

if (process.env.NODE_ENV !== "production") {
  try {
    process.loadEnvFile("../../.env.development");
  } catch {}
}

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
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
