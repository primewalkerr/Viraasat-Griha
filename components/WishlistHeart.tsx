"use client";

import { useEffect, useState, useTransition } from "react";
import { toggleWishlist } from "@/app/wishlist/actions";
import { WISHLIST_COOKIE, parseWishlist } from "@/lib/wishlist";
import { HeartIcon } from "./Icons";

function savedHandles(): string[] {
  const match = document.cookie.split("; ").find((c) => c.startsWith(`${WISHLIST_COOKIE}=`));
  return parseWishlist(match?.slice(WISHLIST_COOKIE.length + 1));
}

/** Heart toggle for one product. "overlay" sits on a card photo; "inline" sits beside Add to bag with a label. */
export default function WishlistHeart({ handle, title, variant = "overlay", initiallySaved }: {
  handle: string; title: string; variant?: "overlay" | "inline"; initiallySaved?: boolean;
}) {
  const [saved, setSaved] = useState(initiallySaved ?? false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (initiallySaved === undefined) setSaved(savedHandles().includes(handle));
  }, [handle, initiallySaved]);

  const onClick = () => {
    const optimistic = !saved;
    setSaved(optimistic);
    startTransition(async () => {
      try { setSaved(await toggleWishlist(handle)); } catch { setSaved(!optimistic); }
    });
  };

  return (
    <button
      type="button"
      className={`wish-heart ${variant}`}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${title} from your wishlist` : `Save ${title} to your wishlist`}
      disabled={pending}
      onClick={onClick}
    >
      <HeartIcon />
      {variant === "inline" && <span>{saved ? "Saved" : "Save"}</span>}
    </button>
  );
}
