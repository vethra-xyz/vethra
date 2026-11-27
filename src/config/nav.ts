import { BRAND } from "@/config/brand";

export const NAV = [
  { href: "/check", label: "Check desk" },
  { href: "/receipts", label: "Receipts" },
  { href: "/limits", label: "Limits" },
  { href: "/method", label: "Method" },
  { href: "/token", label: BRAND.symbol },
] as const;

/** Every public route, for the sitemap. */
export const ROUTES = ["/", "/check", "/receipts", "/limits", "/method", "/api-docs", "/token"] as const;
