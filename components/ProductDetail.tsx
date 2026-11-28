"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { addToBag } from "@/app/bag/actions";
import type { ProductExtras, ProductNotes, ShopifyProductDetail } from "@/lib/shopify";
import WishlistHeart from "./WishlistHeart";

export type ProductOrigin = { city: string; citySlug: string; craft: string; craftHref: string };

function pickDefaultVariant(variants: ShopifyProductDetail["variants"]) {
  return variants.find((v) => v.availableForSale) ?? variants[0];
}

/** Full product detail: gallery, description, variant/size picker, stock status, quantity, add to bag, delivery check, info panels. */
export default function ProductDetail({ product, origin, extras, notes, addedQty = 0 }: {
  product: ShopifyProductDetail; origin: ProductOrigin | null; extras: ProductExtras | null; notes: ProductNotes | null; addedQty?: number;
}) {
  const { title, vendor, descriptionHtml, images, options, variants } = product;
  const defaultVariant = pickDefaultVariant(variants);
  const [selected, setSelected] = useState<Record<string, string>>(defaultVariant?.options ?? {});
  const [mainImage, setMainImage] = useState<string | null>(defaultVariant?.image ?? images[0]?.url ?? null);
  const [qty, setQty] = useState(1);
  const [openPanel, setOpenPanel] = useState(0);
  const [toast, setToast] = useState(addedQty > 0);
  const [pin, setPin] = useState("");
  const [pinMsg, setPinMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (addedQty <= 0) return;
    // Drop ?added= so a refresh or a shared link doesn't show the notice again.
    window.history.replaceState(null, "", window.location.pathname);
    const t = setTimeout(() => setToast(false), 4500);
    return () => clearTimeout(t);
  }, [addedQty]);

  const variant = useMemo(
    () => variants.find((v) => options.every((o) => v.options[o.name] === selected[o.name])) ?? defaultVariant,
    [selected, variants, options, defaultVariant],
  );

  const pickOption = (name: string, value: string) => {
    const next = { ...selected, [name]: value };
    setSelected(next);
    const match = variants.find((v) => options.every((o) => v.options[o.name] === next[o.name]));
    if (match?.image) setMainImage(match.image);
  };

  const checkPin = () => {
    setPinMsg(/^[1-9][0-9]{5}$/.test(pin)
      ? { ok: true, text: `✓ We deliver to ${pin} free of charge. Orders usually arrive 5–9 business days after dispatch.` }
      : { ok: false, text: "Enter a valid 6-digit pincode" });
  };

  const inStock = variant?.availableForSale ?? false;
  const showCompareAt = variant?.compareAtAmount != null && variant.compareAtAmount > variant.amount;
  const photoIndex = Math.max(0, images.findIndex((i) => i.url === mainImage));
  const isNew = extras?.tags.some((t) => t.toLowerCase() === "new") ?? false;

  const sizeLines = [notes?.packedSize && `Packed size: ${notes.packedSize}`, extras?.weight && `Packed weight: ${extras.weight}`].filter(Boolean) as string[];
  const panels: { title: string; body: React.ReactNode }[] = [
    ...(notes?.details ? [{ title: "Details", body: notes.details }] : []),
    ...(sizeLines.length ? [{ title: "Size and weight", body: sizeLines.join("\n") }] : []),
    ...(notes?.care ? [{ title: "Care", body: notes.care }] : []),
    {
      title: "Shipping and returns",
      body: <>Delivery is free anywhere in India. Orders usually arrive 5–9 business days after dispatch.{" "}
        <Link href="/shipping">Read the shipping and returns policy</Link>.</>,
    },
  ];

  return (
    <div className="product-detail">
      {toast && (
        <div className="bag-toast" role="status">
          <span className="tick" aria-hidden="true">✓</span>
          <span className="txt">
            <strong>Added to your bag</strong>
            <span>{title}{variant && variant.title !== "Default Title" ? ` · ${variant.title}` : ""} × {addedQty}</span>
          </span>
          <Link href="/bag">View bag →</Link>
        </div>
      )}

      <div className="product-gallery">
        {images.length > 1 && (
          <div className="product-thumbs">
            {images.map((img, i) => (
              <button key={img.url} type="button" className={`product-thumb${mainImage === img.url ? " active" : ""}`}
                aria-label={`Show photo ${i + 1}`} onClick={() => setMainImage(img.url)}>
                <img src={img.url} alt="" />
              </button>
            ))}
          </div>
        )}
        <div className="product-img">
          {mainImage ? <img src={mainImage} alt={title} /> : <div className="photo-missing">No photo yet</div>}
          {isNew && <span className="img-badge">New</span>}
          {images.length > 1 && <span className="img-count">Photo {photoIndex + 1} of {images.length}</span>}
        </div>
      </div>

      <div className="product-info">
        <div className="product-titles">
          {origin ? <p className="eyebrow">{origin.city} · {origin.craft}</p> : vendor && <p className="eyebrow">{vendor}</p>}
          <h1 className="display h1">{title}</h1>
          {notes?.maker && <p className="product-maker">Made by {notes.maker}{origin ? `, ${origin.city}` : ""}</p>}
        </div>

        <div className="product-priceline">
          <span className="product-price">{variant?.price}</span>
          {showCompareAt && <span className="was">{variant!.compareAtPrice}</span>}
          <span className="incl">Inclusive of taxes</span>
        </div>

        <div className="product-stock">
          <span className="stock-dot" style={{ background: inStock ? "#2f6b47" : "var(--madder)" }} aria-hidden="true" />
          <span className={inStock ? "in" : "out"}>{inStock ? "In stock · ready to dispatch" : "Sold out"}</span>
        </div>

        {/* Shopify-authored product description, same trust level as the title/price; the merchant controls this via Shopify admin. */}
        {descriptionHtml && <div className="product-desc" dangerouslySetInnerHTML={{ __html: descriptionHtml }} />}

        {/* A product with no real variants still gets one Shopify-generated option, "Title": ["Default Title"] — nothing to choose, so skip it. */}
        {options.filter((opt) => opt.values.length > 1).map((opt) => (
          <div key={opt.name} className="product-option">
            <span className="label">{opt.name}</span>
            <div className="product-option-grid">
              {opt.values.map((v) => (
                <button key={v} type="button" className="chip" aria-pressed={selected[opt.name] === v} onClick={() => pickOption(opt.name, v)}>
                  {v}
                </button>
              ))}
            </div>
          </div>
        ))}

        <div className="product-buy">
          {inStock && (
            <div className="qty-stepper">
              <button type="button" aria-label="Fewer" onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button>
              <span>{qty}</span>
              <button type="button" aria-label="More" onClick={() => setQty((q) => q + 1)}>+</button>
            </div>
          )}

          {inStock && variant ? (
            <form action={addToBag} className="product-add">
              <input type="hidden" name="variantId" value={variant.id} />
              <input type="hidden" name="quantity" value={qty} />
              <input type="hidden" name="returnTo" value={`/product/${product.handle}`} />
              <button type="submit" className="btn">Add to bag</button>
            </form>
          ) : (
            <Link className="btn sold" href="/contact">Sold out — notify me</Link>
          )}
          <WishlistHeart handle={product.handle} title={title} variant="inline" />
        </div>

        <div className="pin-check">
          <label htmlFor="pincode">Check delivery to your pincode</label>
          <div className="row">
            <input id="pincode" value={pin} inputMode="numeric" maxLength={6} placeholder="6-digit pincode" autoComplete="postal-code"
              onChange={(e) => { setPin(e.target.value.replace(/\D/g, "").slice(0, 6)); setPinMsg(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") checkPin(); }} />
            <button type="button" onClick={checkPin}>Check</button>
          </div>
          <span className={`msg${pinMsg?.ok ? " ok" : ""}`} role="status">{pinMsg?.text ?? ""}</span>
        </div>

        <ul className="trust-list">
          {origin && <li>✓ Made by hand in {origin.city}</li>}
          <li>✓ Free delivery across India</li>
        </ul>

        <div className="info-panels">
          {panels.map((p, i) => {
            const open = i === openPanel;
            return (
              <div key={p.title} className="info-panel">
                <button type="button" aria-expanded={open} aria-controls={`panel-${i}`} onClick={() => setOpenPanel(open ? -1 : i)}>
                  <span>{p.title}</span><span className="sign" aria-hidden="true">{open ? "−" : "+"}</span>
                </button>
                <div id={`panel-${i}`} className="body" hidden={!open}>{p.body}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
