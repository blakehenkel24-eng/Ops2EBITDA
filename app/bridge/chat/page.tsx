import type { Metadata } from "next";
import { AtlasChat } from "@/components/AtlasChat";
import { pageMetadata } from "@/lib/seo";
import { PRODUCT_CHAT_PATH, PRODUCT_ENDORSED } from "@/lib/product";

export const metadata: Metadata = pageMetadata({
  title: PRODUCT_ENDORSED,
  description: "PE research intelligence for market analysis, company evaluation, and operating insights.",
  path: PRODUCT_CHAT_PATH,
  image: "/api/og/bridge",
});

export default function ProductChatPage() {
  return <AtlasChat fullPage />;
}
