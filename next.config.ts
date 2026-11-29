import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    // The research product was renamed from Atlas IQ to BridgeIQ; keep old links working.
    return [
      { source: "/atlas-iq", destination: "/bridgeiq", permanent: true },
      { source: "/atlas-iq/:path*", destination: "/bridgeiq/:path*", permanent: true },
    ];
  },
};

export default nextConfig;
