"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { NAV } from "@/config/nav";
import { Wordmark } from "@/components/site/Mark";
import { CloseIcon, MenuIcon } from "@/components/site/Icons";
import { NavWallet } from "@/components/wallet/WalletButton";
import { CaBox } from "@/components/site/CaCopy";

/*
 * The reference's header: mono wordmark left, a centre group of links each in a dashed box, a white call to action right
 * (here the wallet button). After 24 px of scroll it gains a border and blur; a thin white line shows scroll progress.
 */
export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header className={`hd ${scrolled ? "scrolled" : ""}`}>
      <div className="wrap-wide hd-in">
        <Link href="/" aria-label="Vethra home" className="shrink-0">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="navbox">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={path === n.href || path.startsWith(`${n.href}/`) ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="hd-right">
          <CaBox compact testid="ca-pill" className="hd-ca hidden max-w-[230px] min-[1180px]:flex" />
          <NavWallet label="Connect wallet" />
          <button type="button" className="menu-btn" aria-label={open ? "Close the menu" : "Open the menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="menu-open">
            {open ? <CloseIcon size={16} /> : <MenuIcon size={18} />}
          </button>
        </div>
      </div>
      <nav className={`mobile-nav ${open ? "open" : ""}`} aria-label="Main (small screens)" data-testid="menu">
        {[{ href: "/", label: "Home" }, ...NAV].map((n) => (
          <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined} onClick={() => setOpen(false)}>
            {n.label}
          </Link>
        ))}
        <CaBox testid="menu-ca" className="mt-3" />
      </nav>
      <span className="hd-progress" aria-hidden="true" />
    </header>
  );
}
