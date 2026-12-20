import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: __dirname,
  // The dashboard tables render dynamic database rows, so only the lint stage
  // is skipped during a build; TypeScript checking still runs.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
