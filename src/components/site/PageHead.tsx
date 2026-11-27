import { Kicker } from "@/components/site/Kicker";

/* Inner page header in the reference's section style: kicker chip, a regular-weight headline, a mono lead. */
export function PageHead({ kicker, title, lead, children }: { kicker: string; title: string; lead?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="relative pb-10 pt-14 sm:pt-20">
      <div className="wrap relative">
        <Kicker label={kicker} />
        <h1 className="h2 mt-6 max-w-[900px]" data-reveal="">
          {title}
        </h1>
        {lead ? (
          <div className="lead mt-5 max-w-[760px]" data-reveal="" style={{ "--delay": "120ms" } as React.CSSProperties}>
            {lead}
          </div>
        ) : null}
        {children}
      </div>
    </section>
  );
}
