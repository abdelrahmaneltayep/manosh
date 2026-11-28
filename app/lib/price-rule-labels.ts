// Labels shared by the price rules list and create pages. Pure, client-safe.
import type { PriceScope } from "./price-visibility";

export const SCOPES: PriceScope[] = ["ALL", "LOGGED_OUT", "CUSTOMER_TAG", "PRODUCT", "COLLECTION"];

export const SCOPE_LABEL: Record<PriceScope, string> = {
  ALL: "Everyone",
  LOGGED_OUT: "Logged-out visitors",
  CUSTOMER_TAG: "Customer tag",
  PRODUCT: "Product",
  COLLECTION: "Collection",
};

export const needsRef = (s: PriceScope) => s === "CUSTOMER_TAG" || s === "PRODUCT" || s === "COLLECTION";

/** Products and collections are chosen with Shopify's resource picker. */
export const pickerType = (s: PriceScope): "product" | "collection" | null => (s === "PRODUCT" ? "product" : s === "COLLECTION" ? "collection" : null);
