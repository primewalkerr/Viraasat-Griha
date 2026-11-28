"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ShopifyProduct } from "@/lib/shopify";

const W = 280, G = 72, EASE = "1.2s cubic-bezier(.65,0,.35,1)", TICK_MS = 3600, SNAP_DELAY = 1300;
const MINI_TICK_MS = 3000, MINI_HOLD_MS = 4000, MINI_GAP = 126, MINI_W = 112;

type Item = ShopifyProduct;
type Mode = "carousel" | "mini" | "static";

const Arrow = ({ dir }: { dir: -1 | 1 }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={dir < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
  </svg>
);

/**
 * "Best of Indian art". Desktop: a slow looping carousel with prev/next arrows. Phones: the "Mobile home prototype"
 * mini carousel (one enlarged centre card with its neighbours faded either side). Plain row on desktop otherwise.
 */
export default function BestStrip({ items }: { items: Item[] }) {
  const n = items.length;
  const [mode, setMode] = useState<Mode>("carousel");
  const [calm, setCalm] = useState(false);
  const [pos, setPos] = useState(n);
  const [snap, setSnap] = useState(false);
  const [centre, setCentre] = useState(0);
  const paused = useRef(false);
  const snapTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tickTimer = useRef<ReturnType<typeof setInterval>>(undefined);
  const miniHeld = useRef(false);
  const miniResume = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 600px)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setCalm(reduced.matches);
      setMode(narrow.matches ? "mini" : n >= 3 && !reduced.matches ? "carousel" : "static");
    };
    update();
    narrow.addEventListener("change", update);
    return () => narrow.removeEventListener("change", update);
  }, [n]);

  // Three copies make the loop seamless; stepping past either end snaps (no animation) to the same item in the middle copy.
  const step = useCallback((delta: number) => {
    clearTimeout(snapTimer.current);
    setSnap(false);
    setPos((p) => {
      const next = p + delta;
      if (next >= 2 * n) snapTimer.current = setTimeout(() => { setSnap(true); setPos(n); }, SNAP_DELAY);
      else if (next < n) snapTimer.current = setTimeout(() => { setSnap(true); setPos(2 * n - 1); }, SNAP_DELAY);
      return next;
    });
  }, [n]);

  useEffect(() => {
    if (mode !== "carousel") return;
    // setInterval's first tick only fires after the full delay, which made the
    // strip sit still for TICK_MS before ever moving; fire the first step
    // quickly instead, then settle into the normal cadence.
    const first = setTimeout(() => { if (!paused.current) step(1); }, 500);
    tickTimer.current = setInterval(() => { if (!paused.current) step(1); }, TICK_MS);
    return () => { clearTimeout(first); clearInterval(tickTimer.current); clearTimeout(snapTimer.current); };
  }, [mode, step]);

  // Mini carousel: advance every 3s unless the viewer tapped, swiped or used an arrow in the last 4s.
  const holdMini = useCallback(() => {
    miniHeld.current = true;
    clearTimeout(miniResume.current);
    miniResume.current = setTimeout(() => { miniHeld.current = false; }, MINI_HOLD_MS);
  }, []);
  const stepMini = (dir: number) => { holdMini(); setCentre((c) => (((c + dir) % n) + n) % n); };

  useEffect(() => {
    if (mode !== "mini" || calm || n < 2) return;
    const t = setInterval(() => { if (!miniHeld.current) setCentre((c) => (c + 1) % n); }, MINI_TICK_MS);
    return () => { clearInterval(t); clearTimeout(miniResume.current); };
  }, [mode, calm, n]);

  // A manual click restarts the auto-advance timer so it doesn't fire right behind the click.
  const manualStep = (delta: number) => {
    step(delta);
    clearInterval(tickTimer.current);
    tickTimer.current = setInterval(() => { if (!paused.current) step(1); }, TICK_MS);
  };

  const card = (c: Item, key: string, style?: React.CSSProperties, hidden = false) => (
    <Link key={key} href={`/product/${c.handle}`} className="best-card" style={style} aria-hidden={hidden || undefined} tabIndex={hidden ? -1 : undefined}>
      <div className="img">
        {c.image ? <img src={c.image} alt={c.title} /> : null}
      </div>
      <div className="body">
        <span className="craft">{c.title}</span>
        <span className="price">{c.price}</span>
      </div>
    </Link>
  );

  if (mode === "mini") {
    const ease = calm ? "none" : "1s cubic-bezier(.45,0,.25,1)";
    return (
      <div className="best-mini"
        onTouchStart={(e) => { holdMini(); touchX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          const start = touchX.current;
          touchX.current = null;
          if (start === null) return;
          const dx = e.changedTouches[0].clientX - start;
          if (Math.abs(dx) > 40) stepMini(dx < 0 ? 1 : -1);
        }}>
        {n > 1 && (
          <>
            <button type="button" aria-label="Previous art" className="best-mini-arrow prev" onClick={() => stepMini(-1)}><Arrow dir={-1} /></button>
            <button type="button" aria-label="Next art" className="best-mini-arrow next" onClick={() => stepMini(1)}><Arrow dir={1} /></button>
          </>
        )}
        {items.map((c, i) => {
          let d = (((i - centre) % n) + n) % n;
          if (d > n / 2) d -= n;
          const on = d === 0, far = Math.abs(d) > 1;
          return card(c, c.handle, {
            position: "absolute", top: on ? 18 : 34, left: `calc(50% + ${d * MINI_GAP - MINI_W / 2}px)`,
            transform: `scale(${on ? 1.14 : 0.94})`, opacity: far ? 0 : on ? 1 : 0.6, zIndex: on ? 3 : 1,
            borderColor: on ? "#b88a3e" : undefined, boxShadow: on ? "0 14px 28px rgba(36,31,26,.28)" : "none",
            pointerEvents: far ? "none" : "auto",
            transition: calm ? "none" : `left ${ease}, top ${ease}, transform ${ease}, opacity 1s ease, box-shadow 1s ease`,
          }, !on);
        })}
      </div>
    );
  }

  if (mode === "static") {
    return <div className="best-viewport"><div className="best-track static">{items.map((c) => card(c, c.handle))}</div></div>;
  }

  // Three copies make the loop seamless; only the middle copy is reachable by keyboard and screen readers.
  const loop = [...items, ...items, ...items];
  return (
    <div className="best-viewport" onMouseEnter={() => (paused.current = true)} onMouseLeave={() => (paused.current = false)}
      onFocus={() => (paused.current = true)} onBlur={() => (paused.current = false)}>
      <button type="button" aria-label="Previous art" className="best-arrow prev" onClick={() => manualStep(-1)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
      <button type="button" aria-label="Next art" className="best-arrow next" onClick={() => manualStep(1)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
      </button>
      <div className="best-track" style={{ transform: `translateX(${-(pos * (W + G) + W / 2)}px)`, transition: snap ? "none" : `transform ${EASE}` }}>
        {loop.map((c, i) => {
          const on = i === pos;
          return card(c, `${c.handle}-${i}`, {
            transform: `scale(${on ? 1.14 : 0.94})`, opacity: on ? 1 : 0.62, zIndex: on ? 2 : 1,
            borderColor: on ? "var(--madder)" : undefined, boxShadow: on ? "0 22px 44px rgba(36,31,26,.22)" : "none",
            transition: snap ? "none" : `transform ${EASE}, opacity ${EASE}, box-shadow ${EASE}`,
          }, i < n || i >= 2 * n);
        })}
      </div>
    </div>
  );
}
