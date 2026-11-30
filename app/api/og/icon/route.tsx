import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { brandFonts, OperatorTwo } from "../_kit/og";

/**
 * The operator "2" icon at any size: /api/og/icon?size=32 (rounded tile) or ?size=180&bleed=1
 * (full bleed, for apple-touch-icon; iOS rounds the corners). Rendered copies live in public/brand/.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const size = Math.min(Math.max(Number(params.get("size")) || 32, 16), 1024);
  const bleed = params.get("bleed") === "1";
  return new ImageResponse(<OperatorTwo size={size} radius={bleed ? 0 : undefined} />, {
    width: size,
    height: size,
    fonts: await brandFonts(),
  });
}
