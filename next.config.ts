import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The whole deck is one prerendered page — ship it as static files so the CDN
  // serves it with no server in the request path at all.
  output: "export",
};

export default nextConfig;
