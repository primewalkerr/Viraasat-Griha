"use client";

import { useEffect } from "react";

/** Slides the sticky site header away while scrolling down and back on any scroll up (design: all headers). */
export default function HeaderAutoHide() {
  useEffect(() => {
    const header = document.querySelector<HTMLElement>(".site-header");
    if (!header) return;
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY, d = y - last;
      if (Math.abs(d) < 6) return;
      last = y;
      const menuOpen = !!document.querySelector("#mobile-menu:not([hidden])");
      header.classList.toggle("tucked", d > 0 && y > 80 && !menuOpen);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      header.classList.remove("tucked");
    };
  }, []);
  return null;
}
