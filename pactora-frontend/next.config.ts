import type { NextConfig } from "next";

const normalizeBackendUrl = (rawValue: string | undefined): string => {
  const defaultUrl =
    process.env.NODE_ENV === "production"
      ? "https://nexmeet-xi.vercel.app"
      : "http://localhost:8000";

  let cleaned = (rawValue ?? "").trim();
  // Strip accidental surrounding quotes pasted into Vercel env vars
  cleaned = cleaned.replace(/^["'`]+|["'`]+$/g, "").trim();

  if (!cleaned) {
    return defaultUrl;
  }

  // Handle accidental protocol typos or bare hostnames
  if (/^wss:\/\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^wss:\/\//i, "https://");
  } else if (/^ws:\/\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^ws:\/\//i, "http://");
  } else if (/^https?\/\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^(https?)\/\//i, "$1://");
  } else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(cleaned)) {
    cleaned = `https://${cleaned}`;
  }

  cleaned = cleaned.replace(/\/+$/, "");

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new Error(
      `Invalid NEXT_PUBLIC_API_URL (${JSON.stringify(rawValue)}): must be a valid http:// or https:// URL`
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Invalid NEXT_PUBLIC_API_URL (${JSON.stringify(rawValue)}): must start with http:// or https://`
    );
  }

  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
};

const nextConfig: NextConfig = {
  ...(process.env.DOCKER_BUILD === "true" ? { output: "standalone" } : {}),
  experimental: {
    optimizePackageImports: ["lucide-react", "framer-motion"],
  },
  async rewrites() {
    const backendUrl = normalizeBackendUrl(process.env.NEXT_PUBLIC_API_URL);

    return [
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
