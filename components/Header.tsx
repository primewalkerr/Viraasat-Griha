import Link from "next/link";
import { cookies } from "next/headers";
import { brand } from "@/lib/content";
import { getCart } from "@/lib/shopify";
import { readSession } from "@/lib/customer-session";
import { BagIcon, HeartIcon, SearchIcon, UserIcon } from "./Icons";
import HeaderAutoHide from "./HeaderAutoHide";
import MobileMenu from "./MobileMenu";

export default async function Header() {
  const cartId = (await cookies()).get("vg_cart_id")?.value;
  const cart = cartId ? await getCart(cartId) : null;
  const count = cart?.totalQuantity ?? 0;
  const loggedIn = Boolean(await readSession());

  return (
    <header className="site-header">
      <HeaderAutoHide />
      <MobileMenu bagCount={count} loggedIn={loggedIn} />
      <Link href="/" className="logo" aria-label="Viraasat Griha, home">
        <img src="/logo.svg" alt="" width={40} height={40} className="logo-mark" />
        <span className="logo-text">
          <span className="logo-en">{brand.name}</span>
          <span className="logo-hi" lang="hi">{brand.nameHi}</span>
        </span>
      </Link>
      <Link href="/search" className="search-btn" aria-label="Search"><SearchIcon /></Link>
      <nav className="nav-icons" aria-label="Search, wishlist, bag and account">
        <Link href="/search"><SearchIcon /><span>Search</span></Link>
        <Link href="/wishlist"><HeartIcon /><span>Wishlist</span></Link>
        <Link href="/bag"><BagIcon />{count > 0 && <span className="bag-count">{count}</span>}<span>Bag</span></Link>
        <Link href={loggedIn ? "/account" : "/login"}><UserIcon /><span>{loggedIn ? "Account" : "Log in"}</span></Link>
      </nav>
    </header>
  );
}
