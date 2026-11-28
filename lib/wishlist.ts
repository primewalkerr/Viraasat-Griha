export const WISHLIST_COOKIE = "vg_wishlist";
export const WISHLIST_MAX = 50; // getShopifyProducts looks up at most 50 handles in one request
export const HANDLE_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;

/** Product handles, newest first. Separator is "." because handles never contain one. */
export function parseWishlist(raw: string | null | undefined): string[] {
  if (!raw) return [];
  let value = raw;
  try { value = decodeURIComponent(raw); } catch { /* keep raw */ }
  return [...new Set(value.split(".").filter((h) => HANDLE_RE.test(h)))].slice(0, WISHLIST_MAX);
}

export function serializeWishlist(handles: string[]): string {
  return handles.slice(0, WISHLIST_MAX).join(".");
}
