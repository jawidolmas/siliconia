/** Tab, Shift+Tab and Enter in the code editor, as plain text edits so they can be tested without a browser. */

export const INDENT = "  ";

/** Replace [from, to) with `insert`, then select [start, end). */
export interface Edit { from: number; to: number; insert: string; start: number; end: number }

export function editFor(text: string, start: number, end: number, key: "Tab" | "Outdent" | "Enter"): Edit | null {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  // A caret at column 0 has no line above it; lastIndexOf(-1) would look at the first character.
  const from = start === 0 ? 0 : lineStart;

  if (key === "Enter") {
    const before = text.slice(from, start);
    const insert = "\n" + before.match(/^[ \t]*/)![0] + (before.trimEnd().endsWith("{") ? INDENT : "");
    return { from: start, to: end, insert, start: start + insert.length, end: start + insert.length };
  }
  if (key === "Tab" && !text.slice(start, end).includes("\n")) {
    return { from: start, to: end, insert: INDENT, start: start + INDENT.length, end: start + INDENT.length };
  }

  // Indent or outdent every line the selection touches. A selection ending at column 0 does not touch that line.
  const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const found = text.indexOf("\n", last);
  const to = found === -1 ? text.length : found;
  const lines = text.slice(from, to).split("\n");
  const changed = lines.map((l) => (key === "Tab" ? INDENT + l : l.replace(/^( {1,2}|\t)/, "")));
  const insert = changed.join("\n");
  if (insert === text.slice(from, to)) return null;
  const first = changed[0].length - lines[0].length;
  const total = insert.length - (to - from);
  const newStart = Math.max(from, start + first);
  return { from, to, insert, start: newStart, end: Math.max(newStart, end + total) };
}
