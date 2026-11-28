"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { addToBag } from "@/app/bag/actions";
import { HANDLE_RE, WISHLIST_COOKIE, parseWishlist, serializeWishlist } from "@/lib/wishlist";

async function write(handles: string[]) {
  // Readable by the page's script so hearts can show their state without a server round trip; holds only product handles.
  (await cookies()).set(WISHLIST_COOKIE, serializeWishlist(handles), { httpOnly: false, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
}

async function read(): Promise<string[]> {
  return parseWishlist((await cookies()).get(WISHLIST_COOKIE)?.value);
}

/** Saves or unsaves one product; returns whether it is saved afterwards. */
export async function toggleWishlist(handle: string): Promise<boolean> {
  if (!HANDLE_RE.test(handle)) return false;
  const list = await read();
  const saved = !list.includes(handle);
  await write(saved ? [handle, ...list] : list.filter((h) => h !== handle));
  revalidatePath("/wishlist");
  return saved;
}

/** "Move to bag": takes the piece off the wishlist, then adds it to the bag (and lands on /bag). */
export async function moveToBag(formData: FormData) {
  const handle = String(formData.get("productSlug") ?? "");
  if (!HANDLE_RE.test(handle)) redirect("/wishlist");
  await write((await read()).filter((h) => h !== handle));
  revalidatePath("/wishlist");
  await addToBag(formData);
}
