"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Phone header menu (design "Mobile home prototype"): ☰ button and a drop-down panel under the header. Hidden on wider screens. */
export default function MobileMenu({ bagCount, loggedIn }: { bagCount: number; loggedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); button.current?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => setOpen(false);

  return (
    <>
      <button ref={button} type="button" className="menu-btn" aria-label="Menu" aria-expanded={open} aria-controls="mobile-menu"
        onClick={() => setOpen((o) => !o)}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      <nav id="mobile-menu" className="menu-panel" aria-label="Menu" hidden={!open}>
        <Link href="/art" onClick={close}>All art</Link>
        <Link href="/wishlist" onClick={close}>Wishlist</Link>
        <Link href="/bag" onClick={close}>
          <span>Bag</span>
          {bagCount > 0 && <span className="menu-count">{bagCount}</span>}
        </Link>
        <Link href={loggedIn ? "/account" : "/login"} onClick={close}>{loggedIn ? "My account" : "Log in"}</Link>
        <Link href="/about" onClick={close}>About</Link>
        <Link href="/contact" onClick={close}>Contact us</Link>
      </nav>
    </>
  );
}
