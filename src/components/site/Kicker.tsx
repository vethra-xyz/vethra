/* The reference's kicker chip: a bright left edge, a square bullet and a mono label. */
export function Kicker({ label, upper = false, className = "" }: { label: string; upper?: boolean; className?: string }) {
  return (
    <p className={`kick ${upper ? "upper" : ""} m-0 ${className}`} data-reveal="">
      {label}
    </p>
  );
}

/** Badge for every feature: "Prototype" really runs here, "Concept" is not built, "Sample data" is not from a live source. */
export function Tag({ kind }: { kind: "proto" | "concept" | "sample" | "live" }) {
  const text = { proto: "Prototype", concept: "Concept", sample: "Sample data", live: "Live" }[kind];
  return <span className={`tagx ${kind}`}>{text}</span>;
}

/** Secondary button with four bracket corners (two drawn by ::before/::after, two by spans). */
export function Brackets() {
  return (
    <>
      <span className="c1" aria-hidden="true" />
      <span className="c2" aria-hidden="true" />
    </>
  );
}
