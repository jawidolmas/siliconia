/** A small static accessibility audit for rendered markup. It reads the HTML string React renders on the server, so it needs no browser.
 *  It catches the mistakes that are easy to make and easy to see in markup: a button nobody can name, a field without a label, a second primary button.
 *  It does not replace trying a page with the keyboard and a screen reader. */
export interface Finding { rule: string; detail: string }

const attrsOf = (raw: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const m of raw.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) out[m[1]] = m[2] ?? "";
  return out;
};
const stripHidden = (inner: string): string =>
  inner
    .replace(/<svg\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>/g, "")
    .replace(/<span\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/span>/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .trim();
const snippet = (s: string) => s.replace(/\s+/g, " ").slice(0, 90);

export function audit(html: string): Finding[] {
  const found: Finding[] = [];
  const add = (rule: string, detail: string) => found.push({ rule, detail });

  // Buttons and links need a name: text, or aria-label. A shape marked aria-hidden does not count.
  for (const m of html.matchAll(/<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const a = attrsOf(m[2]);
    if (!(a["aria-label"] ?? "").trim() && !stripHidden(m[3]) && !(a["aria-labelledby"] ?? "")) add("name", `<${m[1]}> has no name: ${snippet(m[0])}`);
    if (m[1] === "button" && /<button\b/.test(m[3])) add("nested", `a button inside a button: ${snippet(m[0])}`);
  }

  // Form fields need a label: a wrapping <label>, a matching for/id, aria-label or aria-labelledby. A placeholder is not a label.
  const labels = [...html.matchAll(/<label\b[^>]*>[\s\S]*?<\/label>/g)].map((m) => [m.index!, m.index! + m[0].length] as const);
  for (const m of html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
    const a = attrsOf(m[2]);
    if (a.type === "hidden") continue;
    const inside = labels.some(([s, e]) => m.index! > s && m.index! < e);
    const forId = a.id ? new RegExp(`<label[^>]*\\bfor="${a.id}"`).test(html) : false;
    if (!inside && !forId && !(a["aria-label"] ?? "").trim() && !a["aria-labelledby"]) add("label", `<${m[1]}> has no label: ${snippet(m[0])}`);
  }

  // Ids are unique, and `for` and aria-labelledby point at something that exists.
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) add("id", `id used twice: ${id}`);
  for (const m of html.matchAll(/\s(?:for|aria-labelledby)="([^"]+)"/g)) for (const ref of m[1].split(/\s+/)) if (!ids.includes(ref)) add("ref", `points at a missing id: ${ref}`);

  for (const m of html.matchAll(/\stabindex="(-?\d+)"/g)) if (Number(m[1]) > 0) add("tabindex", `tabindex ${m[1]} breaks the natural tab order`);
  for (const m of html.matchAll(/<img\b([^>]*)>/g)) if (!("alt" in attrsOf(m[1]))) add("alt", `image without alt: ${snippet(m[0])}`);
  for (const m of html.matchAll(/<table\b[\s\S]*?<\/table>/g)) if (!/<th\b/.test(m[0])) add("table", `table without header cells: ${snippet(m[0])}`);

  // One primary button per screen, and one page title.
  const primary = (html.match(/class="[^"]*\bk-btn-primary\b/g) ?? []).length;
  if (primary > 1) add("primary", `${primary} primary buttons on one screen`);
  const titles = (html.match(/class="[^"]*\bpage-title\b/g) ?? []).length;
  if (titles > 1) add("title", `${titles} page titles on one screen`);
  if (/<h1\b/.test(html) && titles > 0) add("title", "an h1 and a page title on the same screen");
  return found;
}
