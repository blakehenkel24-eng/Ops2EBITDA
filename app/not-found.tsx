import Link from "next/link";
import { ArrowRight } from "@/components/icons";
import { PRODUCT_CHAT_PATH, PRODUCT_NAME } from "@/lib/product";

export default function NotFound() {
  return (
    <div className="wrap not-found">
      <h1>No page at this address.</h1>
      <p className="lead">The link is old or the page moved. The knowledge base and {PRODUCT_NAME} are still here.</p>
      <div className="actions">
        <Link href="/" className="btn btn--primary">
          Back to the knowledge base
          <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
        </Link>
        <Link href={PRODUCT_CHAT_PATH} className="text-link">
          Ask {PRODUCT_NAME}
        </Link>
      </div>
    </div>
  );
}
