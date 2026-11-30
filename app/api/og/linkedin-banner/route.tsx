import { ImageResponse } from "next/og";
import { BRAND_THESIS } from "@/lib/brand";
import { BANNER_SIZE, brandFonts, LinkedInBanner } from "../_kit/og";

/** LinkedIn company page banner, 1584x396. A rendered copy lives at public/brand/linkedin-banner.png. */
export async function GET() {
  return new ImageResponse(
    <LinkedInBanner thesis={BRAND_THESIS} line="PE operating research. Every claim has a receipt." />,
    { ...BANNER_SIZE, fonts: await brandFonts() },
  );
}
