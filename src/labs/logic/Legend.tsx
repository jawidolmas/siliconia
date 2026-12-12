import "./logic.css";

/** How to read the schematic: the two signal styles and what the moving wave means. */
export function Legend() {
  return (
    <p className="lg-legend">
      <span className="lg-key lg-key1">1 (HIGH) = thick orange wire</span>
      <span className="lg-key lg-key0">0 (OFF) = thin black wire</span>
      <span className="lg-note">Functional, zero-delay model. The moving wave shows signal order by logic depth, not real gate delays.</span>
    </p>
  );
}
