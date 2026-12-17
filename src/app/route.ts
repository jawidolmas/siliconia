/** The address is the app's state, so refresh and the back button work (docs/UI_DESIGN.md section 4).
 *  No hash is the landing page. Everything else is `#/page` or `#/page/id`. */
export type Route =
  | { page: "landing" }
  | { page: "home" }
  | { page: "daily" }
  | { page: "settings" }
  | { page: "debugger" }
  | { page: "lab"; labId: string | null }
  | { page: "learn"; lessonId: string | null }
  | { page: "practice"; challengeId: string | null };

const seg = (s: string | undefined): string | null => {
  if (!s) return null;
  try { return decodeURIComponent(s); } catch { return s; }
};

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const [page, id] = parts;
  switch (page) {
    case undefined: return { page: "landing" };
    case "home": case "app": return { page: "home" }; // "#app" was the old address of the app
    case "daily": return { page: "daily" };
    case "settings": return { page: "settings" };
    case "debugger": return { page: "debugger" };
    // The debugger used to be listed under Lab; old links still work.
    case "lab": return id === "debugger" ? { page: "debugger" } : { page: "lab", labId: seg(id) };
    case "learn": return { page: "learn", lessonId: seg(id) };
    case "practice": return { page: "practice", challengeId: seg(id) };
    default: return { page: "home" };
  }
}

export function hashFor(route: Route): string {
  switch (route.page) {
    case "landing": return "";
    case "lab": return route.labId ? `#/lab/${encodeURIComponent(route.labId)}` : "#/lab";
    case "learn": return route.lessonId ? `#/learn/${encodeURIComponent(route.lessonId)}` : "#/learn";
    case "practice": return route.challengeId ? `#/practice/${encodeURIComponent(route.challengeId)}` : "#/practice";
    default: return `#/${route.page}`;
  }
}

export function navigate(route: Route): void {
  window.location.hash = hashFor(route);
}
