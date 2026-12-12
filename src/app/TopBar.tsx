import { hashFor, type Route } from "./route";
import { activeMenu, menu } from "./nav";
import "./topbar.css";

/** The only navigation on screen: one bar, 48 px, no left rail. Plain links, so middle-click, back and refresh all work. */
export function TopBar({ route }: { route: Route }) {
  const active = activeMenu(route);
  return (
    <header className="topbar">
      <a className="topbar-brand" href="#" aria-label="Siliconia home page">Siliconia</a>
      <nav className="topbar-nav" aria-label="Main">
        {menu.map((m) => (
          <a key={m.id} className="topbar-link" href={hashFor(m.route)} aria-current={m.id === active ? "page" : undefined}>{m.title}</a>
        ))}
      </nav>
      <a className="topbar-link topbar-gear" href={hashFor({ page: "settings" })} aria-label="Settings: export, import and metrics" title="Settings" aria-current={route.page === "settings" ? "page" : undefined}>
        <span aria-hidden="true">⚙</span>
      </a>
    </header>
  );
}
