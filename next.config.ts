import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets the phone link (Cloudflare tunnel) load the app during development.
  allowedDevOrigins: ["*.trycloudflare.com"],
};

export default nextConfig;
