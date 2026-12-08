import type { NextConfig } from "next";
import { apiInternalOrigin } from "./src/lib/api-origin";

const config: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiInternalOrigin()}/api/:path*` }];
  },
};

export default config;
