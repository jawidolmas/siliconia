import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { defaultStore } from "../progress";
import { emptyData } from "../progress/types";
import { DataPanel } from "./DataPanel";

describe("data panel", () => {
  const m = renderToStaticMarkup(<DataPanel data={emptyData()} store={defaultStore} onChanged={async () => undefined} />);
  it("keeps export and import, and holds the numbers the Practice page used to show", () => {
    for (const w of ["Export progress", "Import progress…", "Challenges opened", "Challenges passed", "Time to first pass", "Visits", "Saved only in this browser"]) expect(m).toContain(w);
  });
  it("has a reset that asks first", () => {
    expect(m).toContain("Reset progress…");
    expect(m).not.toContain("Remove everything");
    expect(m).not.toContain("alertdialog");
  });
});
