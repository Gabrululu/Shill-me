import type { NextConfig } from "next";

const config: NextConfig = {
  trailingSlash: true,
  experimental: { useTypeScriptCli: false },
  webpack(config, { isServer }) {
    if (!isServer) config.resolve.fallback = { ...config.resolve.fallback, fs: false };
    // Privy's optional Farcaster mini-app integration. Shill me never runs inside Farcaster.
    config.resolve.alias = { ...config.resolve.alias, "@farcaster/mini-app-solana": false };
    return config;
  },
  output: process.env.SHILL_ME_STATIC === "1" ? "export" : undefined,
};

export default config;
