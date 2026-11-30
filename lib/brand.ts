/**
 * Brand Vol. 02 copy and identifiers shared by the site, the product and exports (see DESIGN.md).
 * Change wording here, not in components.
 */

/** The thesis: the brand's one line. */
export const BRAND_THESIS = "Operations become EBITDA.";

/** The onliness statement, for the method page, meta descriptions and the about line. */
export const BRAND_ONLINESS =
  "The only PE research desk that turns operating evidence into an EBITDA view, with a receipt for every claim.";

/** The signature feature. A receipt is a verbatim quote, its source and its date. */
export const RECEIPT = { singular: "receipt", plural: "receipts", title: "Receipts", label: "Receipt" } as const;

export function receiptCount(n: number): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? RECEIPT.singular : RECEIPT.plural}`;
}

/** The closing report section that turns the thesis into the product's signature output. */
export const BRIDGE_SECTION_TITLE = "From operations to EBITDA";
