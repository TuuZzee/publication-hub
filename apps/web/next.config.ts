import type { NextConfig } from "next";
import { apiInternalOrigin } from "./src/lib/api-origin";

// The HTTP Origin header brackets IPv6 literals. Next's CLI bind address is unbracketed.
const publicHostname = URL.parse(process.env.PUBLIC_BASE_URL ?? "")?.hostname;
const config: NextConfig = {
  ...(process.env.NODE_ENV === "development" &&
    publicHostname === "[::1]" && { allowedDevOrigins: [publicHostname] }),
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiInternalOrigin()}/api/:path*` }];
  },
};

export default config;
