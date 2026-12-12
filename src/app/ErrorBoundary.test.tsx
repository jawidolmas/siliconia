import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary";

describe("ErrorBoundary", () => {
  it("renders its children when nothing fails", () => expect(html(<ErrorBoundary><p>fine</p></ErrorBoundary>)).toContain("fine"));
  it("turns a thrown error into state it can show", () => expect(ErrorBoundary.getDerivedStateFromError(new Error("boom")).error?.message).toBe("boom"));
});
