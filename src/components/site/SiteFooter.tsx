import Link from "next/link";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CaBox } from "@/components/site/CaCopy";
import { DotField } from "@/components/site/DotField";
import { GithubIcon, XIcon } from "@/components/site/Icons";

/* The reference's footer: a dotted particle blob on the left half, wordmark + one line + social squares, then mono link
 * columns on the right half split by a dashed rule, copyright bottom right. */
const COLS = [
  { h: "Product", links: [{ href: "/check", t: "Check desk" }, { href: "/receipts", t: "Receipts" }, { href: "/limits", t: "Limits" }] },
  { h: "Method", links: [{ href: "/method", t: "What is checked" }, { href: "/method#not-checked", t: "What is not" }, { href: "/api-docs", t: "Check API" }] },
  { h: "Token", links: [{ href: "/token", t: BRAND.symbol }, { href: "/token#features", t: "Token features" }] },
  { h: "Chain", links: [{ href: CHAIN.explorer, t: "Explorer", ext: true }, { href: "/llms.txt", t: "llms.txt" }] },
] as const;

export function SiteFooter() {
  return (
    <footer className="ft" data-testid="footer">
      <span className="cross" style={{ left: "calc(50% - 10px)", top: -11 }} aria-hidden="true" />
      <div className="ft-grid">
        <div className="ft-art">
          <DotField variant="blob" />
          <div className="relative z-[1] flex h-full flex-col justify-between gap-10 p-8 sm:pl-[min(46%,300px)] sm:pt-12">
            <div>
              <p className="wordmark m-0 text-[30px]">VETHRA</p>
              <p className="mt-4 max-w-[300px] text-[14px] leading-relaxed text-[#cfcfcf]">{BRAND.slogan}</p>
            </div>
            <div>
              <p className="m-0 text-[13px] text-[#cfcfcf]">Stay connected</p>
              <div className="mt-3 flex gap-2">
                <a className="soc" href={BRAND.x} target="_blank" rel="noreferrer" aria-label={`${BRAND.name} on X`}>
                  <XIcon size={14} />
                </a>
                {hasGithub ? (
                  <a className="soc" href={BRAND.github} target="_blank" rel="noreferrer" aria-label="Source on GitHub">
                    <GithubIcon size={14} />
                  </a>
                ) : null}
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-col justify-between gap-10 p-8 sm:p-12">
          <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
            {COLS.map((c) => (
              <div key={c.h}>
                <h4>{c.h}</h4>
                <ul>
                  {c.links.map((l) =>
                    "ext" in l ? (
                      <li key={l.href}>
                        <a href={l.href} target="_blank" rel="noreferrer">
                          {l.t}
                        </a>
                      </li>
                    ) : (
                      <li key={l.href}>
                        <Link href={l.href}>{l.t}</Link>
                      </li>
                    ),
                  )}
                </ul>
              </div>
            ))}
          </div>
          <div className="grid gap-4">
            <CaBox testid="footer-ca" className="max-w-[520px]" />
            <p className="small m-0">
              Prototype on {CHAIN.name} ({CHAIN.id}). Not affiliated with Robinhood. Not financial advice. © {new Date().getFullYear()} {BRAND.name}.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
