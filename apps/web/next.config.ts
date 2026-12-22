import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@festpass/world",
    "@festpass/contracts",
    "@festpass/runtime",
    "@festpass/auth",
    "@festpass/gate",
    "@festpass/sync",
    "@festpass/referee",
  ],
};

export default nextConfig;
