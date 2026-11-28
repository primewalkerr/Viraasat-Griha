import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import WishlistHeart from "@/components/WishlistHeart";
import { HeartIcon } from "@/components/Icons";
import { getShopifyProducts } from "@/lib/shopify";
import { WISHLIST_COOKIE, parseWishlist } from "@/lib/wishlist";
import { moveToBag } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Wishlist" };

export default async function WishlistPage() {
  const handles = parseWishlist((await cookies()).get(WISHLIST_COOKIE)?.value);
  const found = handles.length ? await getShopifyProducts(handles) : new Map();
  const items = handles.map((h) => found.get(h)).filter((p) => p !== undefined);

  return (
    <main className="main">
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <p className="eyebrow">Saved for later</p>
        <h1 className="display h1">Your wishlist</h1>
        {items.length > 0 && (
          <p className="lede" style={{ margin: 0 }}>
            {items.length} {items.length === 1 ? "piece" : "pieces"} saved on this device
          </p>
        )}
      </div>

      {items.length === 0 ? (
        <div className="bag-empty">
          <span className="wish-empty-icon" aria-hidden="true"><HeartIcon /></span>
          <h2 className="display h2s">Nothing saved yet</h2>
          <p className="lede" style={{ maxWidth: 420, textAlign: "center" }}>Tap the heart on any piece to keep it here for later.</p>
          <Link className="btn" href="/art">Explore art</Link>
        </div>
      ) : (
        <div className="shop-grid">
          {items.map((item) => (
            <div key={item.handle} className="card shop-card">
              <Link href={`/product/${item.handle}`} aria-label={item.title} className="img">
                {item.image ? <img src={item.image} alt={item.title} /> : <div className="photo-missing" />}
              </Link>
              <WishlistHeart handle={item.handle} title={item.title} initiallySaved />
              <div className="body">
                <Link href={`/product/${item.handle}`} className="nm">{item.title}</Link>
                <div className="buy">
                  <span className="price">{item.price}</span>
                  {item.variantId && (
                    <form action={moveToBag}>
                      <input type="hidden" name="productSlug" value={item.handle} />
                      <button type="submit" className="btn" style={{ padding: "10px 18px", fontSize: 14 }}>Move to bag</button>
                    </form>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
