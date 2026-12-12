import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { ErrorBoundary } from "./app/ErrorBoundary";
import "./tokens.css";
import "./styles.css";
import "./ui-kit/kit.css";
createRoot(document.getElementById("root")!).render(<ErrorBoundary><App /></ErrorBoundary>);
