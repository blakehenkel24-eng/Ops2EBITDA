import { redirect } from "next/navigation";
import { PRODUCT_CHAT_PATH } from "@/lib/product";

export default function ProductPage() {
  redirect(PRODUCT_CHAT_PATH);
}
