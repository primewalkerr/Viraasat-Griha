import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { buyAgain } from "@/app/bag/actions";
import { getOrder } from "@/lib/customer-auth";
import { readSession } from "@/lib/customer-session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Order details" };

type Props = { params: Promise<{ id: string }> };

export default async function OrderPage({ params }: Props) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();

  const session = await readSession();
  if (!session) redirect("/login");
  if (Date.now() >= session.expiresAt - 60_000) redirect(`/api/auth/refresh?next=/account/orders/${id}`);

  const order = await getOrder(session.accessToken, id);
  if (!order) notFound();

  const trackUrl = order.tracking?.url ?? order.statusUrl;
  const rebuyable = order.lines.filter((l) => l.variantId);

  return (
    <main className="main">
      <Link href="/account" className="back-shopping">← Back to my orders</Link>

      <div className="order-head">
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <p className="eyebrow">Order details</p>
          <h1 className="display h1">Order {order.number}</h1>
          <p className="lede" style={{ margin: 0 }}>
            Placed on {order.date} · {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
          </p>
        </div>
        <div className="order-actions">
          {order.statusUrl && <a className="ghost" href={order.statusUrl} target="_blank" rel="noopener noreferrer">View receipt</a>}
          {!order.cancelled && trackUrl && <a className="btn" href={trackUrl} target="_blank" rel="noopener noreferrer">Track shipment</a>}
        </div>
      </div>

      <section className="order-panel">
        <div className="order-panel-head">
          <h2 className="display h3">Delivery status</h2>
          <span className={`order-status ${order.tone}`}>{order.status}</span>
        </div>
        {order.cancelled ? (
          <p className="order-note">This order was cancelled. If you were charged, the refund goes back to your original payment method.</p>
        ) : (
          <ol className="order-timeline">
            {order.steps.map((s, i) => (
              <li key={s.label} className={s.done ? "done" : undefined}>
                <span className="dot" aria-hidden="true" />
                <span className="label">{s.label}</span>
                <span className="when">
                  {s.date ?? (i === order.steps.length - 1 && order.expectedDelivery ? `Expected ${order.expectedDelivery}` : s.done ? "" : "Not yet")}
                </span>
              </li>
            ))}
          </ol>
        )}
        {order.tracking && (
          <p className="order-note">
            {order.tracking.company && <>Courier: <strong>{order.tracking.company}</strong></>}
            {order.tracking.company && order.tracking.number && " · "}
            {order.tracking.number && <>Tracking number: <strong>{order.tracking.number}</strong></>}
          </p>
        )}
      </section>

      <div className="order-grid">
        <section className="order-panel">
          <h2 className="display h3">Items in this order</h2>
          <ul className="order-lines">
            {order.lines.map((l, i) => (
              <li key={i}>
                {l.image ? <img src={l.image} alt="" /> : <div className="photo-missing" />}
                <div className="info">
                  <span className="nm">{l.title}</span>
                  <span className="sub">{[l.variant, `Qty ${l.quantity}`].filter(Boolean).join(" · ")}</span>
                </div>
                <span className="price">{l.total}</span>
              </li>
            ))}
          </ul>
        </section>

        <aside className="order-panel">
          <h2 className="display h3">Order summary</h2>
          <dl className="order-sum">
            {order.subtotal && <div><dt>Subtotal</dt><dd>{order.subtotal}</dd></div>}
            <div><dt>Delivery</dt><dd>{order.shipping}</dd></div>
            {order.discount && <div><dt>Discount</dt><dd>{order.discount}</dd></div>}
            <div className="total"><dt>Total</dt><dd>{order.total}</dd></div>
            {order.refunded && <div><dt>Refunded</dt><dd>{order.refunded}</dd></div>}
          </dl>
        </aside>
      </div>

      <div className="order-grid">
        <section className="order-panel">
          <h2 className="display h3">Shipping address</h2>
          {order.address.length ? (
            <p className="order-address">
              {order.address.map((line, i) => <span key={i}>{line}</span>)}
              {order.phone && <span>{order.phone}</span>}
            </p>
          ) : (
            <p className="order-note">No delivery address on this order.</p>
          )}
        </section>
        <section className="order-panel">
          <h2 className="display h3">Payment</h2>
          {order.payment ? (
            <p className="order-address"><span>{order.payment.method}</span><span className="muted">{order.payment.note}</span></p>
          ) : (
            <p className="order-note">No payment recorded yet.</p>
          )}
        </section>
      </div>

      <div className="order-actions">
        {rebuyable.length > 0 && (
          <form action={buyAgain}>
            {rebuyable.map((l, i) => (
              <span key={i} hidden>
                <input type="hidden" name="variantId" value={l.variantId!} />
                <input type="hidden" name="quantity" value={l.quantity} />
              </span>
            ))}
            <button type="submit" className="btn">Buy again</button>
          </form>
        )}
        <Link className="ghost" href="/contact">Need help with this order?</Link>
      </div>
    </main>
  );
}
