import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, codes, events, geography, teams } from "../api";
import { useAuth } from "../auth";
import { useToast } from "../toast";
import type { GameEvent, Match, Province, SportingCode, Team } from "../types";
import { Field, FormSection } from "./Field";
import { Modal } from "./Modal";

function fieldMessage(fields: Record<string, string | string[]>, key: string) {
  const camel = key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  const value = fields[key] ?? fields[camel];
  if (!value) return undefined;
  return Array.isArray(value) ? value[0] : value;
}

function readableMessage(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export const eventStatuses = [
  { value: "planned", label: "Planned" },
  { value: "open", label: "Open for entries" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

export const matchStatuses = [
  { value: "scheduled", label: "Scheduled" },
  { value: "live", label: "Live (in progress)" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

type PeriodRow = { label: string; homeScore: string; awayScore: string };

/* ----------------------------------------------------------------- events */

export function EventFormModal({
  event,
  onClose,
  onSaved,
}: {
  event?: GameEvent;
  onClose: () => void;
  onSaved: (event: GameEvent) => void;
}) {
  const { admin } = useAuth();
  const { notify } = useToast();
  const [codeList, setCodeList] = useState<SportingCode[]>([]);
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});
  const [form, setForm] = useState({
    name: event?.name ?? "",
    code: event?.code ? String(event.code) : "",
    province: event?.province ? String(event.province) : String(admin?.province ?? ""),
    venue: event?.venue ?? "",
    startDate: event?.startDate ?? today(),
    endDate: event?.endDate ?? "",
    status: event?.status ?? "planned",
    description: event?.description ?? "",
    scoresPublic: event?.scoresPublic ?? false,
  });

  const isProvincial = admin?.role === "provincial";

  useEffect(() => {
    void codes.list().then(setCodeList).catch(() => setCodeList([]));
    void geography.provinces().then(setProvinces).catch(() => setProvinces([]));
  }, []);

  const submit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const payload = {
      name: form.name.trim(),
      code: form.code ? Number(form.code) : null,
      province: form.province ? Number(form.province) : null,
      venue: form.venue.trim(),
      startDate: form.startDate,
      endDate: form.endDate || null,
      status: form.status,
      description: form.description.trim(),
      scoresPublic: form.scoresPublic,
    };
    try {
      const saved = event ? await events.update(event.id, payload) : await events.create(payload);
      notify(event ? "Event updated." : `Event “${saved.name}” created.`);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The event could not be saved.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={event ? "Edit event" : "Create an event or competition"}
      onClose={onClose}
      width="wide"
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="event-form" disabled={busy}>
            {busy ? "Saving…" : event ? "Save changes" : "Create event"}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error mb-16" role="alert">
          {error}
        </div>
      )}
      <form id="event-form" onSubmit={(submitEvent) => void submit(submitEvent)} noValidate>
        <div className="form-grid">
          <FormSection>Event details</FormSection>
          <Field label="Event name" htmlFor="event-name" required error={fieldMessage(fields, "name")} className="span-2">
            <input
              id="event-name"
              className="input"
              value={form.name}
              onChange={(next) => setForm({ ...form, name: next.target.value })}
              required
            />
          </Field>
          <Field label="Sporting code" htmlFor="event-code" error={fieldMessage(fields, "code")} hint="Optional — leave blank for a multi-code event.">
            <select
              id="event-code"
              className="select"
              value={form.code}
              onChange={(next) => setForm({ ...form, code: next.target.value })}
            >
              <option value="">Multi-code / not specified</option>
              {codeList.map((code) => (
                <option key={code.id} value={code.id}>
                  {code.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Province" htmlFor="event-province" error={fieldMessage(fields, "province")}>
            <select
              id="event-province"
              className="select"
              value={form.province}
              onChange={(next) => setForm({ ...form, province: next.target.value })}
              disabled={isProvincial}
            >
              <option value="">National / not specified</option>
              {provinces.map((province) => (
                <option key={province.id} value={province.id}>
                  {province.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Venue" htmlFor="event-venue" error={fieldMessage(fields, "venue")}>
            <input
              id="event-venue"
              className="input"
              value={form.venue}
              onChange={(next) => setForm({ ...form, venue: next.target.value })}
            />
          </Field>
          <Field label="Start date" htmlFor="event-start" required error={fieldMessage(fields, "start_date")}>
            <input
              id="event-start"
              className="input"
              type="date"
              value={form.startDate}
              onChange={(next) => setForm({ ...form, startDate: next.target.value })}
              required
            />
          </Field>
          <Field label="End date" htmlFor="event-end" error={fieldMessage(fields, "end_date")}>
            <input
              id="event-end"
              className="input"
              type="date"
              value={form.endDate}
              onChange={(next) => setForm({ ...form, endDate: next.target.value })}
            />
          </Field>
          <Field label="Status" htmlFor="event-status" error={fieldMessage(fields, "status")}>
            <select
              id="event-status"
              className="select"
              value={form.status}
              onChange={(next) => setForm({ ...form, status: next.target.value })}
            >
              {eventStatuses.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
          </Field>
          <FormSection>Public scoreboard</FormSection>
          <Field
            label="Publication"
            htmlFor="event-public"
            className="span-2"
            hint="When published, fixtures, team names and scores for this event appear on the public /live scoreboard without a sign-in. No member or player details are shown."
            error={fieldMessage(fields, "scores_public")}
          >
            <label className="checkbox" style={{ paddingTop: 8 }}>
              <input
                id="event-public"
                type="checkbox"
                checked={form.scoresPublic}
                onChange={(next) => setForm({ ...form, scoresPublic: next.target.checked })}
              />
              Show this event’s scores on the public scoreboard
            </label>
          </Field>
          <Field label="Description" htmlFor="event-description" className="span-2" error={fieldMessage(fields, "description")}>
            <textarea
              id="event-description"
              className="textarea"
              value={form.description}
              onChange={(next) => setForm({ ...form, description: next.target.value })}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

/* ---------------------------------------------------------------- matches */

export function MatchFormModal({
  match,
  presetEvent,
  onClose,
  onSaved,
}: {
  match?: Match;
  presetEvent?: number;
  onClose: () => void;
  onSaved: (match: Match) => void;
}) {
  const { notify } = useToast();
  const [eventList, setEventList] = useState<GameEvent[]>([]);
  const [codeList, setCodeList] = useState<SportingCode[]>([]);
  const [teamList, setTeamList] = useState<Team[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});
  const [form, setForm] = useState({
    event: String(match?.event ?? presetEvent ?? ""),
    code: String(match?.code ?? ""),
    homeTeam: String(match?.homeTeam ?? ""),
    awayTeam: String(match?.awayTeam ?? ""),
    homeScore: match?.homeScore === null || match?.homeScore === undefined ? "" : String(match.homeScore),
    awayScore: match?.awayScore === null || match?.awayScore === undefined ? "" : String(match.awayScore),
    playedAt: match?.playedAt ?? "",
    stage: match?.stage ?? "",
    scoringMode: match?.scoringMode ?? "aggregate",
    periodLabel: match?.periodLabel ?? "",
    clock: match?.clock ?? "",
    status: match?.status ?? "scheduled",
  });
  const [periods, setPeriods] = useState<PeriodRow[]>(() =>
    (match?.periods ?? []).map((period) => ({
      label: period.label,
      homeScore: String(period.homeScore),
      awayScore: String(period.awayScore),
    })),
  );

  useEffect(() => {
    void events
      .list({ pageSize: 200 })
      .then((page) => setEventList(page.results))
      .catch(() => setEventList([]));
    void codes.list().then(setCodeList).catch(() => setCodeList([]));
    void teams
      .list({ pageSize: 200, sort: "name" })
      .then((page) => setTeamList(page.results))
      .catch(() => setTeamList([]));
  }, []);

  const selectedEvent = eventList.find((item) => item.id === Number(form.event));

  useEffect(() => {
    if (selectedEvent && !match) {
      setForm((current) => ({
        ...current,
        code: selectedEvent.code ? String(selectedEvent.code) : current.code,
      }));
    }
  }, [selectedEvent, match]);

  const eligibleTeams = useMemo(() => {
    return teamList.filter((team) => {
      if (form.code && team.code !== Number(form.code)) return false;
      if (selectedEvent?.province && team.province !== selectedEvent.province) return false;
      return true;
    });
  }, [teamList, form.code, selectedEvent]);

  const update = (key: keyof typeof form, value: string) => {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === "code") {
        next.homeTeam = "";
        next.awayTeam = "";
      }
      if (key === "event") {
        next.homeTeam = "";
        next.awayTeam = "";
      }
      return next;
    });
  };

  const periodTotals = useMemo(() => {
    if (periods.length === 0) return null;
    if (periods.some((period) => period.homeScore === "" || period.awayScore === "")) return null;
    const rows = periods.map((period) => ({
      home: Number(period.homeScore),
      away: Number(period.awayScore),
    }));
    if (form.scoringMode === "sets") {
      return {
        home: rows.filter((row) => row.home > row.away).length,
        away: rows.filter((row) => row.away > row.home).length,
      };
    }
    return {
      home: rows.reduce((sum, row) => sum + row.home, 0),
      away: rows.reduce((sum, row) => sum + row.away, 0),
    };
  }, [periods, form.scoringMode]);

  const updatePeriod = (index: number, key: keyof PeriodRow, value: string) => {
    setPeriods((rows) =>
      rows.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)),
    );
  };

  const addPeriod = () => {
    const base = form.periodLabel.trim() || (form.scoringMode === "sets" ? "Set" : "Period");
    setPeriods((rows) => [...rows, { label: `${base} ${rows.length + 1}`, homeScore: "", awayScore: "" }]);
  };

  const submit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    setError("");
    setFields({});
    if (periods.some((period) => period.homeScore === "" || period.awayScore === "")) {
      setError("Enter both scores for every period, or remove the incomplete row.");
      return;
    }
    if (periods.some((period) => Number(period.homeScore) < 0 || Number(period.awayScore) < 0)) {
      setError("Period scores cannot be negative. Remove the minus sign or delete the row.");
      return;
    }
    setBusy(true);
    const payload = {
      event: Number(form.event),
      code: Number(form.code),
      homeTeam: Number(form.homeTeam),
      awayTeam: Number(form.awayTeam),
      homeScore: form.homeScore === "" ? null : Number(form.homeScore),
      awayScore: form.awayScore === "" ? null : Number(form.awayScore),
      playedAt: form.playedAt || null,
      stage: form.stage.trim(),
      scoringMode: form.scoringMode,
      periodLabel: form.periodLabel.trim(),
      clock: form.clock.trim(),
      status: form.status,
      periods: periods.map((period, index) => ({
        label:
          period.label.trim() ||
          `${form.periodLabel.trim() || (form.scoringMode === "sets" ? "Set" : "Period")} ${index + 1}`,
        homeScore: Number(period.homeScore),
        awayScore: Number(period.awayScore),
      })),
    };
    try {
      const saved = match ? await events.updateMatch(match.id, payload) : await events.createMatch(payload);
      notify(match ? "Match updated." : "Match added to the event.");
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The match could not be saved.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={match ? "Edit match" : "Add a match"}
      description="Both teams must play the same code and belong to the event’s province."
      onClose={onClose}
      width="wide"
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="match-form" disabled={busy}>
            {busy ? "Saving…" : match ? "Save changes" : "Add match"}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error mb-16" role="alert">
          {error}
        </div>
      )}
      <form id="match-form" onSubmit={(submitEvent) => void submit(submitEvent)} noValidate>
        <div className="form-grid">
          <FormSection>Fixture</FormSection>
          <Field label="Event" htmlFor="match-event" required error={fieldMessage(fields, "event")} className="span-2">
            <select
              id="match-event"
              className="select"
              value={form.event}
              onChange={(next) => update("event", next.target.value)}
              required
            >
              <option value="">Select event</option>
              {eventList.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} — {item.startDate}
                  {item.provinceName ? ` (${item.provinceName})` : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Sporting code" htmlFor="match-code" required error={fieldMessage(fields, "code")}>
            <select
              id="match-code"
              className="select"
              value={form.code}
              onChange={(next) => update("code", next.target.value)}
              required
            >
              <option value="">Select code</option>
              {codeList.map((code) => (
                <option key={code.id} value={code.id}>
                  {code.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Stage or round" htmlFor="match-stage" error={fieldMessage(fields, "stage")}>
            <input
              id="match-stage"
              className="input"
              value={form.stage}
              onChange={(next) => update("stage", next.target.value)}
              placeholder="e.g. Group A, Semi-final"
            />
          </Field>
          <Field label="Home team" htmlFor="match-home" required error={fieldMessage(fields, "home_team")}>
            <select
              id="match-home"
              className="select"
              value={form.homeTeam}
              onChange={(next) => update("homeTeam", next.target.value)}
              required
            >
              <option value="">Select team</option>
              {eligibleTeams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name} ({team.provinceName})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Away team" htmlFor="match-away" required error={fieldMessage(fields, "away_team")}>
            <select
              id="match-away"
              className="select"
              value={form.awayTeam}
              onChange={(next) => update("awayTeam", next.target.value)}
              required
            >
              <option value="">Select team</option>
              {eligibleTeams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name} ({team.provinceName})
                </option>
              ))}
            </select>
          </Field>

          <FormSection>Result</FormSection>
          <Field label="Home score" htmlFor="match-home-score" error={fieldMessage(fields, "home_score")}>
            <input
              id="match-home-score"
              className="input"
              type="number"
              min={0}
              value={form.homeScore}
              onChange={(next) => update("homeScore", next.target.value)}
            />
          </Field>
          <Field label="Away score" htmlFor="match-away-score" error={fieldMessage(fields, "away_score")}>
            <input
              id="match-away-score"
              className="input"
              type="number"
              min={0}
              value={form.awayScore}
              onChange={(next) => update("awayScore", next.target.value)}
            />
          </Field>
          <Field label="Date played" htmlFor="match-date" error={fieldMessage(fields, "played_at")}>
            <input
              id="match-date"
              className="input"
              type="date"
              value={form.playedAt}
              onChange={(next) => update("playedAt", next.target.value)}
            />
          </Field>
          <Field
            label="Live clock or period"
            htmlFor="match-clock"
            hint="Optional. For example 35', Half-time or Set 2."
            error={fieldMessage(fields, "clock")}
          >
            <input
              id="match-clock"
              className="input"
              maxLength={24}
              value={form.clock}
              onChange={(next) => update("clock", next.target.value)}
              placeholder="e.g. 62'"
            />
          </Field>
          <Field
            label="Match status"
            htmlFor="match-status"
            hint="Set to Live to show the current score on the live scoreboard. Both scores are required for live and completed matches."
            error={fieldMessage(fields, "status")}
          >
            <select
              id="match-status"
              className="select"
              value={form.status}
              onChange={(next) => update("status", next.target.value)}
            >
              {matchStatuses.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
          </Field>

          <FormSection>Sport-specific scoring</FormSection>
          <Field
            label="Scoring method"
            htmlFor="match-scoring-mode"
            hint="Single total suits goals, points or runs. Sets / periods derives the match total from periods won."
            error={fieldMessage(fields, "scoring_mode")}
          >
            <select
              id="match-scoring-mode"
              className="select"
              value={form.scoringMode}
              onChange={(next) =>
                setForm((current) => ({
                  ...current,
                  scoringMode: next.target.value as "aggregate" | "sets",
                  periodLabel:
                    current.periodLabel ||
                    (next.target.value === "sets" ? "Set" : "Period"),
                }))
              }
            >
              <option value="aggregate">Single total (goals, points, runs)</option>
              <option value="sets">Sets / periods won</option>
            </select>
          </Field>
          <Field
            label="Period name"
            htmlFor="match-period-label"
            hint="Used for the next period added and shown above the breakdown."
            error={fieldMessage(fields, "period_label")}
          >
            <input
              id="match-period-label"
              className="input"
              maxLength={24}
              value={form.periodLabel}
              onChange={(next) => setForm((current) => ({ ...current, periodLabel: next.target.value }))}
              placeholder="Set, Quarter, Innings"
            />
          </Field>
          <div className="span-2 period-editor">
            <div className="period-editor-head">
              <span className="small strong">Period scores</span>
              <span className="small muted">
                {form.scoringMode === "sets"
                  ? "Every period needs a winner; the match total is the number of periods won."
                  : "The period scores must add up to the overall home and away totals."}
              </span>
            </div>
            {periods.length === 0 && (
              <p className="small muted">
                Optional. Add a set, quarter, inning or other scoring period to show a breakdown on
                the scoreboard and public board.
              </p>
            )}
            {periods.map((period, index) => (
              <div className="period-row" key={index}>
                <input
                  className="input"
                  aria-label={`Period ${index + 1} name`}
                  value={period.label}
                  onChange={(next) => updatePeriod(index, "label", next.target.value)}
                  placeholder={`${form.periodLabel || "Period"} ${index + 1}`}
                />
                <input
                  className="input numeric"
                  aria-label={`Period ${index + 1} home score`}
                  type="number"
                  min={0}
                  value={period.homeScore}
                  onChange={(next) => updatePeriod(index, "homeScore", next.target.value)}
                  placeholder="Home"
                />
                <span className="muted" aria-hidden="true">
                  –
                </span>
                <input
                  className="input numeric"
                  aria-label={`Period ${index + 1} away score`}
                  type="number"
                  min={0}
                  value={period.awayScore}
                  onChange={(next) => updatePeriod(index, "awayScore", next.target.value)}
                  placeholder="Away"
                />
                <button
                  className="btn btn-ghost btn-small"
                  type="button"
                  onClick={() => setPeriods((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}
                >
                  Remove
                </button>
              </div>
            ))}
            {fieldMessage(fields, "periods") && (
              <span className="field-error">
                {readableMessage(
                  fieldMessage(fields, "periods"),
                  "Check the period scores and try again.",
                )}
              </span>
            )}
            <div className="field-row wrap" style={{ marginTop: 8 }}>
              <button className="btn btn-secondary btn-small" type="button" onClick={addPeriod}>
                + Add period
              </button>
              {periodTotals && (
                <button
                  className="btn btn-ghost btn-small"
                  type="button"
                  onClick={() =>
                    setForm((current) => ({
                      ...current,
                      homeScore: String(periodTotals.home),
                      awayScore: String(periodTotals.away),
                    }))
                  }
                >
                  Use {form.scoringMode === "sets" ? "periods won" : "period sum"} ({periodTotals.home}–
                  {periodTotals.away})
                </button>
              )}
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}
