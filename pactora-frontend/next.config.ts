import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.DOCKER_BUILD === "true" ? { output: "standalone" } : {}),
  experimental: {
    optimizePackageImports: ["lucide-react", "framer-motion"],
  },
  async rewrites() {
    const rawBackendUrl = (process.env.NEXT_PUBLIC_API_URL ?? "").trim();
    const backendUrl = (
      rawBackendUrl ||
      (process.env.NODE_ENV === "production"
        ? "https://nexmeet-xi.vercel.app"
        : "http://localhost:8000")
    ).replace(/\/+$/, "");

    if (!/^https?:\/\//i.test(backendUrl)) {
      throw new Error(
        "Invalid NEXT_PUBLIC_API_URL: must start with http:// or https://"
      );
    }

    return [
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
