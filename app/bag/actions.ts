"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { addCartLine, createCart, getShopifyProduct, removeCartLine, updateCartLine } from "@/lib/shopify";

const COOKIE = "vg_cart_id";

async function getCartId(): Promise<string | null> {
  return (await cookies()).get(COOKIE)?.value ?? null;
}

async function setCartId(id: string) {
  (await cookies()).set(COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
}

/**
 * Adds a Shopify variant to the bag, creating the cart if this is the first item.
 * Pass `variantId` + `quantity` directly (the product detail page, which knows which
 * variant is selected); simpler callers can pass just `productSlug` and get that
 * product's first variant at quantity 1, as before.
 */
export async function addToBag(formData: FormData) {
  const productSlug = String(formData.get("productSlug") ?? "");
  const quantity = Math.max(1, Number(formData.get("quantity") ?? 1));
  let variantId = String(formData.get("variantId") ?? "");
  if (!variantId) {
    const product = productSlug ? await getShopifyProduct(productSlug) : null;
    variantId = product?.variantId ?? "";
  }
  let stockLimited = false;
  if (variantId) {
    const cartId = await getCartId();
    const cart = cartId ? await addCartLine(cartId, variantId, quantity) : null;
    const resolved = cart ?? (await createCart(variantId, quantity));
    if (resolved && resolved.id !== cartId) await setCartId(resolved.id);
    stockLimited = resolved?.stockLimited ?? false;
  }
  revalidatePath("/", "layout"); // the header's bag-count badge lives in the root layout
  // The product page asks to come back to itself (it then shows "Added to your bag"); only its own path is accepted.
  const returnTo = String(formData.get("returnTo") ?? "");
  const back = /^\/product\/[a-z0-9-]+$/.test(returnTo) ? returnTo : null;
  redirect(stockLimited ? "/bag?notice=stock" : back ? `${back}?added=${quantity}` : "/bag");
}

/** Adds every item of a past order back to the bag (form fields: repeated `variantId` + `quantity` pairs). */
export async function buyAgain(formData: FormData) {
  const ids = formData.getAll("variantId").map(String).filter((id) => id.startsWith("gid://shopify/ProductVariant/"));
  const qtys = formData.getAll("quantity").map((q) => Math.max(1, Number(q) || 1));
  let cartId = await getCartId();
  let stockLimited = false;
  for (const [i, variantId] of ids.entries()) {
    const cart = (cartId ? await addCartLine(cartId, variantId, qtys[i] ?? 1) : null) ?? (await createCart(variantId, qtys[i] ?? 1));
    if (!cart) { stockLimited = true; continue; }
    if (cart.id !== cartId) { cartId = cart.id; await setCartId(cart.id); }
    stockLimited ||= cart.stockLimited;
  }
  revalidatePath("/", "layout");
  redirect(stockLimited ? "/bag?notice=stock" : "/bag");
}

export async function updateBagLine(formData: FormData) {
  const lineId = String(formData.get("lineId") ?? "");
  const quantity = Math.max(1, Number(formData.get("quantity") ?? 1));
  const cartId = await getCartId();
  const cart = cartId && lineId ? await updateCartLine(cartId, lineId, quantity) : null;
  revalidatePath("/", "layout");
  redirect(cart?.stockLimited ? "/bag?notice=stock" : "/bag");
}

export async function removeBagLine(formData: FormData) {
  const lineId = String(formData.get("lineId") ?? "");
  const cartId = await getCartId();
  if (cartId && lineId) await removeCartLine(cartId, lineId);
  revalidatePath("/", "layout");
  redirect("/bag");
}
