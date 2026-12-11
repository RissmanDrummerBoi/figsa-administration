import type { ReactNode } from "react";
import { Icon } from "./Icon";

const tone: Record<string, string> = {
  active: "pill-green",
  paid: "pill-green",
  completed: "pill-green",
  live: "pill-red",
  in_progress: "pill-blue",
  no_fee: "pill-grey",
  not_set: "pill-grey",
  scheduled: "pill-blue",
  open: "pill-blue",
  partial: "pill-amber",
  unpaid: "pill-amber",
  expired: "pill-red",
  inactive: "pill-red",
  cancelled: "pill-red",
  voided: "pill-red",
  draft: "pill-grey",
  closed: "pill-grey",
  pending: "pill-amber",
  rejected: "pill-red",
};

const labels: Record<string, string> = {
  no_fee: "No fee",
  not_set: "Not set",
  active: "Active",
  inactive: "Inactive",
  expired: "Expired",
  paid: "Paid",
  unpaid: "Unpaid",
  partial: "Part paid",
  scheduled: "Scheduled",
  completed: "Completed",
  live: "Live",
  cancelled: "Cancelled",
  open: "Open",
  closed: "Closed",
  draft: "Draft",
  voided: "Voided",
  pending: "Pending review",
  rejected: "Rejected",
};

export function StatusPill({ value, label }: { value: string; label?: string }) {
  return (
    <span className={`pill ${tone[value] ?? "pill-grey"}`}>
      {label ?? labels[value] ?? value.replace(/_/g, " ")}
    </span>
  );
}

export function StatCard({
  label,
  value,
  note,
  tone,
  icon,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: "accent" | "gold";
  icon?: string;
}) {
  return (
    <div className={`stat-card${tone ? ` ${tone}` : ""}`}>
      <div className="flex items-center" style={{ justifyContent: "space-between", gap: 10 }}>
        <span className="stat-label">{label}</span>
        {icon && <Icon name={icon} size={18} style={{ opacity: 0.55 }} />}
      </div>
      <span className="stat-value">{value}</span>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}
