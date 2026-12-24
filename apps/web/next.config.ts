import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@festpass/world",
    "@festpass/company",
    "@festpass/contracts",
    "@festpass/runtime",
    "@festpass/auth",
    "@festpass/gate",
    "@festpass/sync",
  ],
};

export default nextConfig;
