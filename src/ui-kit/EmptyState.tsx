import { Button } from "./Button";

export interface EmptyStateProps {
  /** One sentence. */
  message: string;
  /** The one thing the person can do next. */
  action?: { label: string; onClick(): void };
}

export function EmptyState({ message, action }: EmptyStateProps) {
  return (
    <div className="k-empty">
      <p>{message}</p>
      {action && <Button variant="primary" onClick={action.onClick}>{action.label}</Button>}
    </div>
  );
}
