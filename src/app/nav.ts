import type { Route } from "./route";

export interface MenuItem {
  id: "home" | "lab" | "learn" | "practice";
  title: string;
  /** The question this section answers. */
  answers: string;
  route: Route;
}

/** The four places in the top bar. Unbuilt sections are not listed. Settings is the gear, not a menu item. */
export const menu: readonly MenuItem[] = [
  { id: "home", title: "Home", answers: "What do I do now?", route: { page: "home" } },
  { id: "lab", title: "Lab", answers: "Let me experiment", route: { page: "lab", labId: null } },
  { id: "learn", title: "Learn", answers: "Teach me", route: { page: "learn", lessonId: null } },
  { id: "practice", title: "Practice", answers: "Test me", route: { page: "practice", challengeId: null } },
];

/** Which menu item is lit for a page. The daily loop is a routine that opens from Home, so Home stays lit. */
export function activeMenu(route: Route): MenuItem["id"] | null {
  switch (route.page) {
    case "home": case "daily": return "home";
    case "lab": return "lab";
    case "learn": return "learn";
    case "practice": return "practice";
    default: return null;
  }
}

export const pageTitle = (route: Route): string => {
  switch (route.page) {
    case "landing": return "Siliconia - Learn how computers really work";
    case "home": return "Home - Siliconia";
    case "daily": return "Daily loop - Siliconia";
    case "settings": return "Settings - Siliconia";
    case "lab": return "Lab - Siliconia";
    case "learn": return "Learn - Siliconia";
    case "practice": return "Practice - Siliconia";
  }
};
