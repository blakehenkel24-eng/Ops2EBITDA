import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
  async redirects() {
    // The research product was Atlas IQ, then BridgeIQ, now Bridge; keep old links working.
    return [
      { source: "/atlas-iq", destination: "/bridge", permanent: true },
      { source: "/atlas-iq/:path*", destination: "/bridge/:path*", permanent: true },
      { source: "/bridgeiq", destination: "/bridge", permanent: true },
      { source: "/bridgeiq/:path*", destination: "/bridge/:path*", permanent: true },
    ];
  },
};

// Durable report runs (lib/atlas/workflows/research-run.ts) need the Workflow build plugin.
export default withWorkflow(nextConfig);
