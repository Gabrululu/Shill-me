import type { NextConfig } from "next";

const config: NextConfig = {
  trailingSlash: true,
  experimental: { useTypeScriptCli: false },
  webpack(config, { isServer }) {
    if (!isServer) config.resolve.fallback = { ...config.resolve.fallback, fs: false };
    return config;
  },
  output: process.env.ATENEA_STATIC === "1" ? "export" : undefined,
};

export default config;
