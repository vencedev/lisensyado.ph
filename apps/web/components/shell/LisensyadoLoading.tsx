export function LisensyadoLoading({
  overlay = false,
}: {
  overlay?: boolean;
}) {
  return (
    <div
      role="status"
      aria-label="Loading Lisensyado"
      className={`lisensyado-loading ${
        overlay ? "lisensyado-loading--overlay" : ""
      }`}
    >
      <svg
        className="lisensyado-loading__signature"
        viewBox="0 0 320 112"
        aria-hidden="true"
      >
        <text
          className="lisensyado-loading__word"
          x="16"
          y="66"
          textLength="286"
          lengthAdjust="spacingAndGlyphs"
        >
          Lisensyado
        </text>
        <path
          className="lisensyado-loading__underline"
          d="M24 82c50 13 193 12 264-5 13-3 20-7 24-13"
        />
      </svg>
      <span className="sr-only">Loading Lisensyado...</span>
    </div>
  );
}
