/**
 * The research product's identity. Renaming the product starts here: every
 * visible name, link and export filename reads from these values.
 */
export const PRODUCT_NAME = "BridgeIQ";

/** Used in export filenames. */
export const PRODUCT_SLUG = "bridgeiq";

/** Base path of the product's pages; the chat lives under it. */
export const PRODUCT_PATH = "/bridgeiq";
export const PRODUCT_CHAT_PATH = `${PRODUCT_PATH}/chat`;

/**
 * Author names earlier versions wrote into Word redlines. Documents exported
 * under an old name must still be recognised as the product's own proposals.
 */
const LEGACY_AUTHOR_NAMES = ["Atlas IQ"];

export function isProductAuthor(author: string | undefined) {
  return author === PRODUCT_NAME || (author !== undefined && LEGACY_AUTHOR_NAMES.includes(author));
}
