import type { MatchPeriod } from "../types";

export function PeriodBreakdown({
  periods,
  label = "Period scores",
}: {
  periods?: MatchPeriod[] | null;
  label?: string;
}) {
  if (!periods || periods.length === 0) return null;
  return (
    <div className="period-breakdown" role="group" aria-label={label}>
      {periods.map((period) => (
        <span className="period-chip" key={period.id ?? period.order}>
          <span className="period-chip-label">{period.label}</span>
          <span className="period-chip-score">
            {period.homeScore}–{period.awayScore}
          </span>
        </span>
      ))}
    </div>
  );
}
