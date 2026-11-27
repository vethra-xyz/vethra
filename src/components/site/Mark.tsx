/*
 * Vethra mark: public/brand/mark.webp (the owner's two-tone mark, built by referensi/tools/apply-owner-assets.mjs;
 * bump the ?v= below when the file changes). Plain <img>, not next/image, so small sizes
 * never render blank.
 */
const MARK_SRC = "/brand/mark.webp?v=aa82f2eb";

export function MarkGlyph({ size = 26 }: { size?: number }) {
  return (
    <img src={MARK_SRC} alt="" width={size} height={size} style={{ width: size, height: size }} data-testid="brand-mark" aria-hidden="true" />
  );
}

/** Wordmark in the reference's mono capitals. */
export function Wordmark({ size = 18 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      <MarkGlyph size={Math.round(size * 1.45)} />
      <span>VETHRA</span>
    </span>
  );
}
