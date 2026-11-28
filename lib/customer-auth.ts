import "server-only";
import { config } from "./config";

const API_VERSION = "2025-01";
const SCOPE = "openid email customer-account-api:full";

function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

function authBase(): string {
  return `https://shopify.com/authentication/${config.shopId}`;
}

export function redirectUri(): string {
  return `${config.siteUrl}/api/auth/callback`;
}

export type OAuthStart = { url: string; verifier: string; state: string };

/** Builds the redirect to Shopify's hosted login. Verifier/state must be stashed and checked on callback. */
export async function buildAuthorizeUrl(): Promise<OAuthStart> {
  const verifier = randomToken();
  const state = randomToken(16);
  const challenge = await pkceChallenge(verifier);
  const url = new URL(`${authBase()}/oauth/authorize`);
  url.searchParams.set("client_id", config.customerAccountClientId!);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("scope", SCOPE);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return { url: url.toString(), verifier, state };
}

export type TokenSet = { accessToken: string; refreshToken: string; idToken: string; expiresAt: number };

function toTokenSet(json: any): TokenSet {
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    idToken: json.id_token,
    expiresAt: Date.now() + json.expires_in * 1000,
  };
}

export async function exchangeCode(code: string, verifier: string): Promise<TokenSet | null> {
  try {
    const res = await fetch(`${authBase()}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: config.customerAccountClientId!,
        redirect_uri: redirectUri(),
        code,
        code_verifier: verifier,
      }),
    });
    if (!res.ok) { console.error("Shopify token exchange failed:", res.status, await res.text()); return null; }
    return toTokenSet(await res.json());
  } catch (e) {
    console.error("Shopify token exchange:", e);
    return null;
  }
}

export async function refreshTokens(refreshToken: string): Promise<TokenSet | null> {
  try {
    const res = await fetch(`${authBase()}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: config.customerAccountClientId!,
        refresh_token: refreshToken,
      }),
    });
    if (!res.ok) return null;
    return toTokenSet(await res.json());
  } catch (e) {
    console.error("Shopify token refresh:", e);
    return null;
  }
}

export function logoutUrl(idToken: string): string {
  const url = new URL(`${authBase()}/logout`);
  url.searchParams.set("id_token_hint", idToken);
  url.searchParams.set("post_logout_redirect_uri", config.siteUrl);
  return url.toString();
}

/* ------------------------------------------------------------- customer data */

async function customerAccountFetch<T>(accessToken: string, query: string, variables?: Record<string, unknown>): Promise<T | null> {
  try {
    const res = await fetch(`https://shopify.com/${config.shopId}/account/customer/api/${API_VERSION}/graphql`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: accessToken },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
    });
    if (!res.ok) { console.error("Shopify Customer Account API:", res.status, await res.text()); return null; }
    const json = await res.json();
    if (json.errors) { console.error("Shopify Customer Account API:", json.errors); return null; }
    return json.data as T;
  } catch (e) {
    console.error("Shopify Customer Account API:", e);
    return null;
  }
}

export type OrderTone = "delivered" | "processing" | "cancelled" | "active";
export type CustomerOrder = { id: string; number: string; date: string; status: string; tone: OrderTone; href: string | null; total: string; images: string[] };
export type CustomerAddress = { id: string; name: string | null; address1: string | null; address2: string | null; city: string | null; province: string | null; zip: string | null; phone: string | null; isDefault: boolean };
export type Customer = { firstName: string | null; lastName: string | null; email: string | null; orders: CustomerOrder[]; addresses: CustomerAddress[] };

const CUSTOMER_QUERY = `
  query Customer {
    customer {
      firstName lastName
      emailAddress { emailAddress }
      defaultAddress { id }
      addresses(first: 10) {
        edges { node { id firstName lastName address1 address2 city zoneCode zip phoneNumber } }
      }
      orders(first: 10, sortKey: PROCESSED_AT, reverse: true) {
        edges { node {
          id name processedAt cancelledAt financialStatus fulfillmentStatus
          totalPrice { amount currencyCode }
          lineItems(first: 3) { edges { node { image { url } } } }
        } }
      }
    }
  }
`;

function formatPrice(amount: string, currency: string): string {
  const n = Number(amount);
  return currency === "INR" ? `₹${n.toLocaleString("en-IN")}` : `${currency} ${n.toLocaleString("en-IN")}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}

function httpsOrNull(url: unknown): string | null {
  return typeof url === "string" && url.startsWith("https://") ? url : null;
}

const ORDER_GID = "gid://shopify/Order/";

function orderPath(gid: string): string | null {
  const id = gid.startsWith(ORDER_GID) ? gid.slice(ORDER_GID.length) : "";
  return /^\d+$/.test(id) ? `/account/orders/${id}` : null;
}

// Customer Account API 2025-01 reports shipment progress in fulfillmentStatus (DELIVERED, IN_TRANSIT, ...), not FULFILLED/UNFULFILLED.
const FULFILLMENT_LABELS: Record<string, [string, OrderTone]> = {
  DELIVERED: ["Delivered", "delivered"],
  PICKED_UP: ["Delivered", "delivered"],
  OUT_FOR_DELIVERY: ["Out for delivery", "active"],
  ATTEMPTED_TO_DELIVER: ["Delivery attempted", "processing"],
  IN_TRANSIT: ["Shipped", "active"],
  ON_ITS_WAY: ["Shipped", "active"],
  CONFIRMED: ["Shipped", "active"],
  MULTIPLE_SHIPMENTS: ["Shipped in parts", "active"],
  READY_FOR_PICKUP: ["Ready for pickup", "active"],
  PREPARING_FOR_SHIPPING: ["Preparing to ship", "processing"],
  THERE_WAS_A_PROBLEM: ["Delivery issue", "processing"],
};

function humanStatus(o: { cancelledAt: string | null; fulfillmentStatus: string | null; financialStatus: string | null }): [string, OrderTone] {
  if (o.cancelledAt) return ["Cancelled", "cancelled"];
  if (o.financialStatus === "REFUNDED") return ["Refunded", "cancelled"];
  const shipped = o.fulfillmentStatus ? FULFILLMENT_LABELS[o.fulfillmentStatus] : undefined;
  if (shipped) return shipped;
  if (o.financialStatus === "PAID" || o.financialStatus === "PARTIALLY_REFUNDED") return ["Processing", "processing"];
  if (o.financialStatus === "VOIDED" || o.financialStatus === "EXPIRED") return ["Payment not completed", "cancelled"];
  return ["Order placed", "processing"];
}

export async function getCustomer(accessToken: string): Promise<Customer | null> {
  const data = await customerAccountFetch<{ customer: any }>(accessToken, CUSTOMER_QUERY);
  const c = data?.customer;
  if (!c) return null;
  return {
    firstName: c.firstName ?? null,
    lastName: c.lastName ?? null,
    email: c.emailAddress?.emailAddress ?? null,
    orders: (c.orders?.edges ?? []).map(({ node: o }: any) => {
      const [status, tone] = humanStatus(o);
      return {
        id: o.id,
        number: o.name,
        date: new Date(o.processedAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }),
        status,
        tone,
        href: orderPath(o.id),
        total: formatPrice(o.totalPrice.amount, o.totalPrice.currencyCode),
        images: (o.lineItems?.edges ?? []).map((e: any) => e.node.image?.url).filter(Boolean),
      };
    }),
    addresses: (c.addresses?.edges ?? []).map(({ node: a }: any) => ({
      id: a.id,
      name: [a.firstName, a.lastName].filter(Boolean).join(" ") || null,
      address1: a.address1 ?? null,
      address2: a.address2 ?? null,
      city: a.city ?? null,
      province: a.zoneCode ?? null,
      zip: a.zip ?? null,
      phone: a.phoneNumber ?? null,
      isDefault: a.id === c.defaultAddress?.id,
    })),
  };
}

/* ------------------------------------------------------------- one order */

export type OrderStep = { label: string; date: string | null; done: boolean };
export type OrderLine = { title: string; variant: string | null; quantity: number; total: string; image: string | null; variantId: string | null };
export type OrderDetail = {
  number: string; date: string; itemCount: number; status: string; tone: OrderTone; cancelled: boolean;
  steps: OrderStep[]; expectedDelivery: string | null;
  tracking: { company: string | null; number: string | null; url: string | null } | null;
  statusUrl: string | null;
  lines: OrderLine[];
  subtotal: string | null; shipping: string; discount: string | null; refunded: string | null; total: string;
  address: string[]; phone: string | null;
  payment: { method: string; note: string } | null;
};

const ORDER_QUERY = `
  query Order($id: ID!) {
    order(id: $id) {
      name processedAt cancelledAt financialStatus fulfillmentStatus statusPageUrl
      subtotal { amount currencyCode }
      totalShipping { amount currencyCode }
      totalRefunded { amount currencyCode }
      totalPrice { amount currencyCode }
      shippingAddress { formatted(withName: true) phoneNumber }
      lineItems(first: 50) { edges { node {
        title variantTitle quantity variantId
        totalPrice { amount currencyCode }
        totalDiscount { amount currencyCode }
        image { url }
      } } }
      fulfillments(first: 10) { edges { node {
        createdAt estimatedDeliveryAt latestShipmentStatus
        trackingInformation { company number url }
        events(first: 50) { edges { node { status happenedAt } } }
      } } }
      transactions {
        kind status type processedAt createdAt
        typeDetails { name }
        paymentDetails { ... on CardPaymentDetails { cardBrand last4 } }
      }
    }
  }
`;

// Timeline stages: 0 placed, 1 packed, 2 shipped, 3 out for delivery, 4 delivered.
const EVENT_STAGE: Record<string, number> = {
  LABEL_PRINTED: 1, LABEL_PURCHASED: 1, CONFIRMED: 1, READY_FOR_PICKUP: 1,
  CARRIER_PICKED_UP: 2, IN_TRANSIT: 2, DELAYED: 2,
  OUT_FOR_DELIVERY: 3, ATTEMPTED_DELIVERY: 3,
  DELIVERED: 4, PICKED_UP: 4,
};
const ORDER_STAGE: Record<string, number> = {
  CONFIRMED: 1, READY_FOR_PICKUP: 1,
  ON_ITS_WAY: 2, IN_TRANSIT: 2, MULTIPLE_SHIPMENTS: 2,
  OUT_FOR_DELIVERY: 3, ATTEMPTED_TO_DELIVER: 3,
  DELIVERED: 4, PICKED_UP: 4,
};
const STEP_LABELS = ["Order placed", "Packed", "Shipped", "Out for delivery", "Delivered"];

function buildSteps(o: any, fulfillments: any[]): { steps: OrderStep[]; expectedDelivery: string | null } {
  const firstAt: (string | null)[] = [o.processedAt, null, null, null, null];
  let stage = ORDER_STAGE[o.fulfillmentStatus] ?? 0;
  for (const f of fulfillments) {
    stage = Math.max(stage, 1);
    if (!firstAt[1] || f.createdAt < firstAt[1]) firstAt[1] = f.createdAt;
    for (const { node: e } of f.events?.edges ?? []) {
      const s = EVENT_STAGE[e.status];
      if (s === undefined) continue;
      stage = Math.max(stage, s);
      if (!firstAt[s] || e.happenedAt < firstAt[s]!) firstAt[s] = e.happenedAt;
    }
  }
  const eta = fulfillments.map((f) => f.estimatedDeliveryAt).filter(Boolean).sort().pop() ?? null;
  return {
    steps: STEP_LABELS.map((label, i) => ({ label, done: i <= stage, date: i <= stage && firstAt[i] ? formatDate(firstAt[i]!) : null })),
    expectedDelivery: stage < 4 && eta ? formatDate(eta) : null,
  };
}

function describePayment(o: any): { method: string; note: string } | null {
  const txs: any[] = o.transactions ?? [];
  const tx = txs.find((t) => t.status === "SUCCESS" && (t.kind === "SALE" || t.kind === "CAPTURE")) ?? txs[0];
  if (!tx) return null;
  const card = tx.paymentDetails?.last4 ? `${tx.paymentDetails.cardBrand ?? "Card"} ending ${tx.paymentDetails.last4}` : null;
  const method = tx.type === "CASH_ON_DELIVERY" ? "Cash on delivery" : card ?? tx.typeDetails?.name ?? "Online payment";
  const paidAt = tx.processedAt ?? tx.createdAt;
  const note =
    o.financialStatus === "PAID" ? `Paid on ${formatDate(paidAt)}`
    : o.financialStatus === "REFUNDED" ? "Refunded"
    : o.financialStatus === "PARTIALLY_REFUNDED" ? "Partly refunded"
    : tx.type === "CASH_ON_DELIVERY" ? "To pay when it arrives"
    : "Payment pending";
  return { method, note };
}

/** One of the logged-in customer's orders, by the numeric part of its Shopify id. Null if not theirs or not found. */
export async function getOrder(accessToken: string, numericId: string): Promise<OrderDetail | null> {
  if (!/^\d+$/.test(numericId)) return null;
  const data = await customerAccountFetch<{ order: any }>(accessToken, ORDER_QUERY, { id: `${ORDER_GID}${numericId}` });
  const o = data?.order;
  if (!o) return null;

  const lineNodes: any[] = (o.lineItems?.edges ?? []).map((e: any) => e.node);
  const fulfillments: any[] = (o.fulfillments?.edges ?? []).map((e: any) => e.node);
  const currency = o.totalPrice.currencyCode;
  const discount = lineNodes.reduce((sum, l) => sum + Number(l.totalDiscount?.amount ?? 0), 0);
  const tracking = fulfillments.flatMap((f) => f.trackingInformation ?? []).find((t: any) => t.number || t.company) ?? null;
  const [status, tone] = humanStatus(o);
  const { steps, expectedDelivery } = buildSteps(o, fulfillments);

  return {
    number: o.name,
    date: formatDate(o.processedAt),
    itemCount: lineNodes.reduce((n, l) => n + l.quantity, 0),
    status, tone,
    cancelled: Boolean(o.cancelledAt),
    steps, expectedDelivery,
    tracking: tracking ? { company: tracking.company ?? null, number: tracking.number ?? null, url: httpsOrNull(tracking.url) } : null,
    statusUrl: httpsOrNull(o.statusPageUrl),
    lines: lineNodes.map((l) => ({
      title: l.title,
      variant: l.variantTitle && l.variantTitle !== "Default Title" ? l.variantTitle : null,
      quantity: l.quantity,
      total: l.totalPrice ? formatPrice(l.totalPrice.amount, l.totalPrice.currencyCode) : "",
      image: l.image?.url ?? null,
      variantId: l.variantId ?? null,
    })),
    subtotal: o.subtotal ? formatPrice(o.subtotal.amount, o.subtotal.currencyCode) : null,
    shipping: Number(o.totalShipping.amount) === 0 ? "Free" : formatPrice(o.totalShipping.amount, o.totalShipping.currencyCode),
    discount: discount > 0 ? `− ${formatPrice(String(discount), currency)}` : null,
    refunded: Number(o.totalRefunded.amount) > 0 ? `− ${formatPrice(o.totalRefunded.amount, o.totalRefunded.currencyCode)}` : null,
    total: formatPrice(o.totalPrice.amount, currency),
    address: o.shippingAddress?.formatted ?? [],
    phone: o.shippingAddress?.phoneNumber ?? null,
    payment: describePayment(o),
  };
}
