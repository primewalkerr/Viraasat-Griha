import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Photo from "@/components/Photo";
import ProductDetail, { type ProductOrigin } from "@/components/ProductDetail";
import WishlistHeart from "@/components/WishlistHeart";
import { addToBag } from "@/app/bag/actions";
import { dummyPrice } from "@/lib/content";
import {
  getAllProducts, getCollectionProducts, getProductExtras, getProductNotes, getShopifyProduct, getShopifyProductDetail, type ShopifyProduct,
} from "@/lib/shopify";
import { getProduct, listArt, type ArtCard } from "@/lib/site";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ added?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = (await params).slug;
  const a = await getProduct(slug);
  if (a) return { title: `${a.craft}, ${a.city}`, description: `${a.craft} from ${a.city}, ${a.state}.` };
  const item = await getShopifyProduct(slug);
  return item ? { title: item.title } : { title: "Product not found" };
}

/**
 * Two things can live at this URL: a craft's overview (slug = city-craft, e.g. "madhubani-madhubani-painting")
 * which shows every real piece in that craft's Shopify collection as a grid once one exists, or — when the
 * slug doesn't match any craft — a single real Shopify product looked up directly by its own handle (what
 * each grid card links to).
 */
export default async function ProductPage({ params, searchParams }: Props) {
  const slug = (await params).slug;
  const a = await getProduct(slug);

  if (a) {
    const items = a.shopLive && a.collectionHandle ? await getCollectionProducts(a.collectionHandle) : [];
    return items.length > 0 ? <CraftGrid craft={a} items={items} /> : <CraftPlaceholder craft={a} />;
  }

  const detail = await getShopifyProductDetail(slug);
  if (!detail) notFound();

  const [extras, notes, arts, catalogue, { added }] = await Promise.all([
    getProductExtras(slug), getProductNotes(slug), listArt(), getAllProducts(), searchParams,
  ]);
  // Where the piece comes from: the craft whose Shopify collection it sits in.
  const art = extras ? arts.find((x) => x.collectionHandle && extras.collectionHandles.includes(x.collectionHandle)) : undefined;
  const origin: ProductOrigin | null = art
    ? { city: art.city, citySlug: art.citySlug, craft: art.craft, craftHref: `/product/${art.productSlug}` }
    : null;
  const sameCraft = art?.collectionHandle ? await getCollectionProducts(art.collectionHandle) : [];
  const seen = new Set([slug]);
  const related = [...sameCraft, ...catalogue].filter((p) => !seen.has(p.handle) && (seen.add(p.handle), true)).slice(0, 4);
  const addedQty = Number(added);

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/">Home</Link><span aria-hidden="true">/</span>
        {origin ? (
          <>
            <Link href={`/city/${origin.citySlug}`}>{origin.city}</Link><span aria-hidden="true">/</span>
            <Link href={origin.craftHref}>{origin.craft}</Link><span aria-hidden="true">/</span>
          </>
        ) : (
          <><Link href="/art">All art</Link><span aria-hidden="true">/</span></>
        )}
        <span aria-current="page">{detail.title}</span>
      </nav>
      <main className="main product-main">
        <ProductDetail product={detail} origin={origin} extras={extras} notes={notes}
          addedQty={Number.isInteger(addedQty) && addedQty > 0 && addedQty < 100 ? addedQty : 0} />
      </main>
      {related.length > 0 && (
        <section className="also-like" aria-labelledby="also-h">
          <h2 id="also-h" className="display h2s">You may also like</h2>
          <div className="also-grid">
            {related.map((p) => (
              <Link key={p.handle} href={`/product/${p.handle}`} className="card also-card">
                <div className="img">{p.image ? <img src={p.image} alt={p.title} className="ph" /> : <div className="photo-missing" />}</div>
                <div className="body">
                  <span className="nm">{p.title}</span>
                  <span className="price">{p.price}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/** Every real piece in a craft's Shopify collection, each card linking to its own product page. */
function CraftGrid({ craft: a, items }: { craft: ArtCard; items: ShopifyProduct[] }) {
  return (
    <main className="main">
      <p className="eyebrow">{a.category}</p>
      <h1 className="display h1">{a.craft}</h1>
      <p className="lede" style={{ marginBottom: 24 }}>
        From {a.city}, {a.state}. {items.length} piece{items.length === 1 ? "" : "s"} available.
      </p>
      <div className="art-grid">
        {items.map((item) => (
          <div key={item.handle} className="card wish-host">
            <Link href={`/product/${item.handle}`} className="art-card">
              <div className="img">
                {item.image ? <img src={item.image} alt={item.title} className="ph" /> : null}
              </div>
              <div className="body">
                <span className="craft">{item.title}</span>
                <span className="price">{item.price}</span>
              </div>
            </Link>
            <WishlistHeart handle={item.handle} title={item.title} />
          </div>
        ))}
      </div>
      <div style={{ marginTop: 24 }}>
        <Link className="ghost" href={`/city/${a.citySlug}`}>See the city &amp; story</Link>
      </div>
    </main>
  );
}

/** No live collection yet for this craft: the original single-slug placeholder/real-product behaviour. */
async function CraftPlaceholder({ craft: a }: { craft: ArtCard }) {
  const shopify = await getShopifyProduct(a.productSlug);
  return (
    <main className="main">
      <div className="product-detail">
        <div className="product-img">
          {shopify?.image
            ? <img src={shopify.image} alt={`${a.craft} from ${a.city}`} />
            : <Photo media={a.photo} alt={`${a.craft} from ${a.city}`} />}
        </div>
        <div className="product-info">
          <p className="eyebrow">{a.category}</p>
          <h1 className="display h1">{a.craft}</h1>
          <p className="lede">From {a.city}, {a.state}.</p>
          <p className="product-price">{shopify?.price ?? dummyPrice(a.productSlug)}</p>
          {shopify ? (
            <p className="lede" style={{ maxWidth: 480 }}>
              Made by hand in {a.city}. See the story and the shops that sell it on the {a.city} page.
            </p>
          ) : (
            <p className="lede" style={{ maxWidth: 480 }}>
              This price and page are placeholders. The shop will open here once it is connected to Shopify; until
              then, read the story of {a.craft.toLowerCase()} and see the shops that sell it on the {a.city} page.
            </p>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
            {shopify && (
              <form action={addToBag}>
                <input type="hidden" name="productSlug" value={a.productSlug} />
                <button type="submit" className="btn">Add to bag</button>
              </form>
            )}
            <Link className={shopify ? "ghost" : "btn"} href={`/city/${a.citySlug}`}>See the city &amp; story</Link>
            <Link className="ghost" href="/contact">Ask about this piece</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
