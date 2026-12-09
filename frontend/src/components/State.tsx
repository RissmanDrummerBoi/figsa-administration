import type { ReactNode } from "react";
import { Icon } from "./Icon";

export function LoadingScreen({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="loading-screen" role="status" aria-live="polite">
      <div className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function Spinner({ small = false }: { small?: boolean }) {
  return <span className={`spinner${small ? " small" : ""}`} aria-hidden="true" />;
}

export function ErrorState({
  message,
  onRetry,
  title = "We could not load this page",
}: {
  message: string;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <div className="card card-pad empty" role="alert">
      <div className="empty-icon" style={{ background: "var(--danger-soft)", color: "var(--danger)" }}>
        <Icon name="alert" size={24} />
      </div>
      <h3>{title}</h3>
      <p>{message}</p>
      {onRetry && (
        <button className="btn btn-secondary" onClick={onRetry} type="button">
          <Icon name="refresh" size={16} /> Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  icon = "info",
  title,
  description,
  action,
}: {
  icon?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty" style={{ padding: "34px 20px", textAlign: "center" }}>
      <div className="empty-icon">
        <Icon name={icon} size={24} />
      </div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function SkeletonRows({ rows = 5, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }} aria-hidden="true">
      {Array.from({ length: rows }).map((_, row) => (
        <div key={row} style={{ display: "flex", gap: 14 }}>
          {Array.from({ length: columns }).map((__, column) => (
            <div
              key={column}
              className="skeleton"
              style={{ height: 14, flex: column === 0 ? 2 : 1 }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  count,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  count: number;
  onPageChange: (page: number) => void;
}) {
  if (count <= pageSize) return null;
  const pages = Math.max(1, Math.ceil(count / pageSize));
  return (
    <div
      className="card-footer"
      style={{ justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--line)" }}
    >
      <span className="small muted">
        Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, count)} of {count}
      </span>
      <div className="field-row">
        <button
          className="btn btn-secondary btn-small"
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <Icon name="chevronLeft" size={15} /> Previous
        </button>
        <span className="small muted">
          Page {page} of {pages}
        </span>
        <button
          className="btn btn-secondary btn-small"
          type="button"
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
        >
          Next <Icon name="chevronRight" size={15} />
        </button>
      </div>
    </div>
  );
}
