export type BadgeStatus = "neutral" | "success" | "warning" | "danger";

/** Every status has a word and a shape, never colour alone. */
const GLYPH: Record<BadgeStatus, string> = { neutral: "○", success: "✓", warning: "!", danger: "✕" };

export interface BadgeProps {
  status?: BadgeStatus;
  /** The word. Required: a badge without text is not allowed. */
  children: string;
  /** Replaces the default shape, for example the model-fidelity glyphs. */
  glyph?: string;
  title?: string;
}

export function Badge({ status = "neutral", children, glyph, title }: BadgeProps) {
  return (
    <span className={`k-badge k-badge-${status}`} title={title}>
      <span aria-hidden="true">{glyph ?? GLYPH[status]}</span> {children}
    </span>
  );
}
