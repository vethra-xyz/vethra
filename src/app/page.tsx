import type { Metadata } from "next";
import Link from "next/link";
import { BRAND, CHAIN } from "@/config/brand";
import { Brackets, Kicker, Tag } from "@/components/site/Kicker";
import { DotField } from "@/components/site/DotField";
import { LivePreview } from "@/components/home/LivePreview";
import { FeeCharts } from "@/components/home/FeeCharts";
import { JsonLd } from "@/components/JsonLd";
import { NOT_CHECKED } from "@/lib/check/card";
import { appLd, HOME_DESCRIPTION, HOME_TITLE, pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

const STEPS = [
  { n: "01", t: "Type the request", d: 'Write it in words: "send 25 USDG to 0x…" or "check my USDG balance". The parser turns it into a draft, or asks a question when anything is unclear.' },
  { n: "02", t: "Read the check card", d: "The draft runs against the newest block. One card shows network, token identity, amount, recipient, fee, measured balance changes and warnings." },
  { n: "03", t: "Sign in your wallet", d: "Only your wallet signs. The card is checked again right before the wallet opens, then the receipt shows what actually landed." },
];

const FEATURES = [
  { t: "Measured balance changes", d: "The transfer runs inside one eth_call at your address. Both balances are read before and after, so fees on transfer and blocked addresses show up." },
  { t: "Token identity, not symbols", d: "USDG, WETH and stock tokens resolve to one proven address each. A copy with the same symbol gets a warning." },
  { t: "Recipient history", d: "Contract or wallet, transaction count, ETH held, and lookalikes of addresses you used before." },
  { t: "Signed-intent receipts", d: "Optional on-chain route: your signature binds token, recipient, amount and the hash of your request words, under your own daily caps." },
];

const CATALOGUE = [
  { t: "Amount over balance", l: "Do not sign", w: 100 },
  { t: "Lookalike of an address you used", l: "Do not sign", w: 100 },
  { t: "Transfer fails on the newest block", l: "Do not sign", w: 100 },
  { t: "Token copies a known symbol", l: "Warning", w: 62 },
  { t: "Recipient is a contract", l: "Warning", w: 62 },
  { t: "Recipient has no history", l: "Warning", w: 62 },
  { t: "Stock token with transfer rules", l: "Note", w: 28 },
];

export default function Home() {
  return (
    <>
      <JsonLd data={appLd} />
      {/* ---------- hero ---------- */}
      <section className="relative overflow-hidden" data-testid="hero">
        <DotField variant="hands" />
        <div className="wrap relative z-[1] flex min-h-[560px] flex-col items-center justify-center pb-24 pt-20 text-center sm:min-h-[620px] sm:pt-24">
          <div className="hero-in flex flex-col items-center">
            <p className="kick m-0">Pre-sign check cards for {CHAIN.name}</p>
            <h1 className="h1 mt-7 max-w-[960px]">{BRAND.slogan}</h1>
            <p className="lead mx-auto mt-6 max-w-[620px]">
              {BRAND.tagline} The parser is deterministic code, not a language model, and nothing is ever signed for you.
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
              <Link href="/check" className="btn btn-white" data-testid="hero-cta">
                Open the check desk
              </Link>
              <Link href="#how" className="btn btn-brk">
                <Brackets />
                See how it works
              </Link>
            </div>
            <p className="small mt-6">
              <Tag kind="proto" /> transfers of ETH and ERC-20 tokens · <Tag kind="concept" /> swaps
            </p>
          </div>
        </div>
      </section>

      {/* ---------- window on a halftone band ---------- */}
      <section className="band band-b relative halftone" data-testid="preview-band">
        <div className="wrap relative">
          <span className="cross" style={{ left: "calc(var(--gutter) - 10px)", top: -11 }} aria-hidden="true" />
          <span className="cross" style={{ right: "calc(var(--gutter) - 10px)", top: -11 }} aria-hidden="true" />
          <span className="cross" style={{ left: "calc(var(--gutter) - 10px)", bottom: -11 }} aria-hidden="true" />
          <span className="cross" style={{ right: "calc(var(--gutter) - 10px)", bottom: -11 }} aria-hidden="true" />
          <div className="mx-auto max-w-[780px] py-0">
            <LivePreview />
          </div>
        </div>
      </section>

      {/* ---------- how it works ---------- */}
      <section id="how" className="py-24 sm:py-32">
        <div className="wrap text-center">
          <Kicker label="How it works" />
          <h2 className="h2 mx-auto mt-7 max-w-[620px]" data-reveal="">
            Read the transfer before it is real.
          </h2>
          <p className="lead mx-auto mt-5 max-w-[560px]" data-reveal="">
            Three steps, one card, and the signature stays in your wallet.
          </p>
        </div>
        <div className="wrap mt-14 grid grid-cols-1 gap-6 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <article key={s.n} className="step" data-stripe="" data-reveal="" style={{ "--delay": `${i * 110}ms` } as React.CSSProperties}>
              <span className="big" aria-hidden="true">
                {s.n}
              </span>
              <span className="tag brk relative self-start">
                <Brackets />
                Step {s.n}
              </span>
              <div className="relative">
                <h3>{s.t}</h3>
                <p className="small m-0">{s.d}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ---------- split: what the card reads ---------- */}
      <section className="band band-b" id="reads">
        <span className="cross" style={{ left: "calc(33% - 10px)", top: -11 }} aria-hidden="true" />
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,33%)_minmax(0,1fr)]">
          <div className="relative border-b border-dashed border-[var(--dash)] lg:border-b-0 lg:border-r">
            <div className="halftone-soft absolute inset-0" data-wipe="" aria-hidden="true" />
            <div className="relative px-[var(--gutter)] py-16 lg:pl-[max(var(--gutter),calc((100vw-var(--wide))/2))] lg:pr-10">
              <p className="kick upper m-0">What the card reads</p>
              <div className="mt-6">
                {FEATURES.map((f, i) => (
                  <div className="feat" key={f.t} data-reveal="" style={{ "--delay": `${i * 90}ms` } as React.CSSProperties}>
                    <h3 className="bullet">{f.t}</h3>
                    <p className="small mb-0 mt-2">{f.d}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="px-[var(--gutter)] py-16 lg:pl-14 lg:pr-[max(var(--gutter),calc((100vw-var(--wide))/2))]">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_260px] md:items-start">
              <h2 className="h2 text-[clamp(30px,3.4vw,44px)]" data-reveal="">
                Every line comes from the chain, not from the assistant.
              </h2>
              <p className="small m-0" data-reveal="">
                Vethra reads Robinhood Chain at the newest block for every card. Nothing on the card is typed by a model or copied from the request.
              </p>
            </div>
            <div className="mt-8">
              <FeeCharts />
            </div>
            <p className="mono mb-3 mt-9 text-[12.5px] uppercase tracking-[0.06em] text-[#cfcfcf]">Warning catalogue</p>
            <div data-bars="" data-rows="">
              {CATALOGUE.map((c) => (
                <div className="row" key={c.t}>
                  <span className="bullet shrink-0 text-[#cfcfcf]" aria-hidden="true" />
                  <span className="mono min-w-0 flex-1 text-[13px]">{c.t}</span>
                  <span className="mono hidden w-[110px] text-[12.5px] text-muted sm:inline">{c.l}</span>
                  <span className="meter w-[90px] shrink-0 sm:w-[126px]" aria-hidden="true">
                    <span style={{ "--w": `${c.w}%` } as React.CSSProperties} />
                  </span>
                </div>
              ))}
            </div>
            <p className="small mt-4">
              Full list with the reason for each: <Link className="underline" href="/method">method</Link>.
            </p>
          </div>
        </div>
      </section>

      {/* ---------- limits (the reference's testimonial slot, used for honest limits) ---------- */}
      <section className="py-24 sm:py-32" id="limits">
        <div className="wrap text-center">
          <Kicker label="Limits" />
          <h2 className="h2 mx-auto mt-7 max-w-[760px]" data-reveal="">
            What a check card does not tell you.
          </h2>
          <p className="lead mx-auto mt-5 max-w-[540px]" data-reveal="">
            A card with no warning means these checks found nothing. It does not mean the transfer is risk free.
          </p>
        </div>
        <div className="wrap mt-14 grid grid-cols-1 items-end gap-6 md:grid-cols-3">
          {NOT_CHECKED.slice(0, 3).map((t, i) => (
            <article key={t} className={`qcard ${i === 1 ? "halftone md:min-h-[300px]" : ""}`} data-reveal="" style={{ "--delay": `${i * 100}ms` } as React.CSSProperties}>
              <span className="q" aria-hidden="true">
                &ldquo;
              </span>
              <p className="mono m-0 text-[13.5px] leading-relaxed text-[#e5e5e5]">{t}.</p>
              <p className="mt-5 text-[15px]">Not checked</p>
              <p className="small m-0">Read the full method</p>
            </article>
          ))}
        </div>
      </section>

      {/* ---------- free now / token features (the reference's pricing slot, no prices) ---------- */}
      <section className="band band-b" id="token">
        <div className="wrap grid grid-cols-1 gap-12 py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:items-center">
          <div>
            <Kicker label="Use it" />
            <h2 className="h2 mt-7" data-reveal="">
              Free to use, no token needed.
            </h2>
            <p className="mt-5 max-w-[420px] text-[15px] text-[#d0d0d0]" data-reveal="">
              The check desk works without {BRAND.symbol}. Token features are Concepts: they are not built, and nothing here promises any value.
            </p>
          </div>
          <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
            <div className="plan relative">
              <span className="cross" style={{ left: -11, top: -11 }} aria-hidden="true" />
              <span className="cross" style={{ right: -11, top: -11 }} aria-hidden="true" />
              <span className="cross" style={{ left: -11, bottom: -11 }} aria-hidden="true" />
              <span className="cross" style={{ right: -11, bottom: -11 }} aria-hidden="true" />
              <div className="flex items-center justify-between gap-3">
                <span className="mono text-[15px] text-[#cfcfcf]">Check desk</span>
                <Tag kind="proto" />
              </div>
              <p className="mono mt-5 text-[34px] leading-none">Free</p>
              <p className="small mt-2">runs now, wallet optional</p>
              <hr className="my-5 border-[var(--line)]" />
              <ul>
                <li>Balance checks and transfer drafts</li>
                <li>Measured simulation on the newest block</li>
                <li>Warnings and checked / not-checked lists</li>
                <li>Receipt: predicted vs landed</li>
                <li>Check API for assistants (12 a minute)</li>
              </ul>
              <Link href="/check" className="btn btn-white mt-6 w-full">
                Open the check desk
              </Link>
            </div>
            <div className="plan md:mt-8">
              <div className="flex items-center justify-between gap-3">
                <span className="mono text-[15px] text-[#cfcfcf]">{BRAND.symbol} token features</span>
                <Tag kind="concept" />
              </div>
              <p className="mono mt-5 text-[34px] leading-none">Later</p>
              <p className="small mt-2">not built; community token</p>
              <hr className="my-5 border-[var(--line)]" />
              <ul>
                <li>Extra Check API quota</li>
                <li>Bulk simulation of many drafts</li>
                <li>Advanced analysis reports</li>
              </ul>
              <Link href="/token" className="btn btn-brk mt-6">
                <Brackets />
                About {BRAND.symbol}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- CTA ---------- */}
      <section className="py-24 sm:py-28">
        <div className="wrap grid grid-cols-1 items-center gap-10 md:grid-cols-[minmax(0,1fr)_320px]">
          <div>
            <Kicker label={`Start with ${BRAND.name}`} />
            <h2 className="h2 mt-7 max-w-[560px]" data-reveal="">
              Ready to read before you sign?
            </h2>
          </div>
          <div data-reveal="">
            <p className="m-0 text-[14.5px] text-[#d6d6d6]">Paste any address to try it without a wallet. Connect one when you want to sign.</p>
            <Link href="/check" className="btn btn-brk mt-6">
              <Brackets />
              Open the check desk
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
