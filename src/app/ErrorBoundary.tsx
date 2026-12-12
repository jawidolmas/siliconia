import { Component, type ErrorInfo, type ReactNode } from "react";

interface State { error: Error | null }

/** Shows what went wrong instead of a blank page when a screen fails to draw. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(error, info.componentStack); }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" style={{ maxWidth: 720, margin: "48px auto", padding: "0 16px", font: "14px/20px system-ui, sans-serif" }}>
        <h1 style={{ fontSize: 20 }}>Something went wrong</h1>
        <p>Siliconia could not draw this screen. Copy the message below when you report it.</p>
        <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", padding: 12, border: "1px solid currentColor" }}>{error.stack ?? String(error)}</pre>
        <p><button type="button" onClick={() => { window.location.hash = ""; window.location.reload(); }}>Go to the start page</button></p>
      </div>
    );
  }
}
