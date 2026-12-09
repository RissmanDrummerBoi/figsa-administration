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
    clock: match?.clock ?? "",
    status: match?.status ?? "scheduled",
  });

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

  const submit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const payload = {
      event: Number(form.event),
      code: Number(form.code),
      homeTeam: Number(form.homeTeam),
      awayTeam: Number(form.awayTeam),
      homeScore: form.homeScore === "" ? null : Number(form.homeScore),
      awayScore: form.awayScore === "" ? null : Number(form.awayScore),
      playedAt: form.playedAt || null,
      stage: form.stage.trim(),
      clock: form.clock.trim(),
      status: form.status,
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
        </div>
      </form>
    </Modal>
  );
}
