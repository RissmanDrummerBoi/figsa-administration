import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { codes, events, formatDate } from "../api";
import { MatchFormModal, matchStatuses } from "../components/CompetitionForms";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Icon } from "../components/Icon";
import { LiveScoreboard } from "../components/LiveScoreboard";
import { PageHeader } from "../components/PageHeader";
import { PeriodBreakdown } from "../components/PeriodBreakdown";
import { EmptyState, ErrorState, Pagination, SkeletonRows } from "../components/State";
import { StatusPill } from "../components/Status";
import { useAsync } from "../hooks";
import { useToast } from "../toast";
import type { GameEvent, Match, SportingCode } from "../types";

export function ScoresPage() {
  const { notify } = useToast();
  const [eventId, setEventId] = useState("");
  const [codeId, setCodeId] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Match | undefined>();
  const [deleteTarget, setDeleteTarget] = useState<Match | null>(null);
  const [eventList, setEventList] = useState<GameEvent[]>([]);
  const [codeList, setCodeList] = useState<SportingCode[]>([]);

  useEffect(() => {
    void events.list({ pageSize: 200 }).then((rows) => setEventList(rows.results)).catch(() => setEventList([]));
    void codes.list().then(setCodeList).catch(() => setCodeList([]));
  }, []);

  const overview = useAsync(
    () => (eventId ? events.overview(Number(eventId)) : Promise.resolve(null)),
    [eventId],
  );

  const allMatches = useAsync(
    () =>
      events.matches({
        eventId: eventId || undefined,
        codeId: codeId || undefined,
        status: status || undefined,
        page,
        pageSize: 25,
      }),
    [eventId, codeId, status, page],
  );

  const matches = useMemo(() => {
    if (eventId && overview.data) return overview.data.matches;
    return allMatches.data?.results ?? [];
  }, [eventId, overview.data, allMatches.data]);

  const standings = overview.data?.standings ?? [];
  const loading = eventId ? overview.loading : allMatches.loading;
  const error = eventId ? overview.error : allMatches.error;
  const reload = eventId ? overview.reload : allMatches.reload;

  return (
    <div className="section-stack">
      <PageHeader
        title="Scores and results"
        subtitle="Capture match scores, follow live fixtures and review the standings calculated from completed matches."
        actions={
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              setEditing(undefined);
              setShowForm(true);
            }}
          >
            <Icon name="plus" size={17} /> Add match
          </button>
        }
      />

      <LiveScoreboard eventId={eventId ? Number(eventId) : undefined} />

      <div className="card">
        <div className="card-body">
          <div className="toolbar">
            <select
              className="select"
              value={eventId}
              onChange={(event) => {
                setEventId(event.target.value);
                setPage(1);
              }}
              aria-label="Select event"
            >
              <option value="">All events</option>
              {eventList.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.name} — {formatDate(event.startDate)}
                </option>
              ))}
            </select>
            <select
              className="select"
              value={codeId}
              onChange={(event) => {
                setCodeId(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by code"
            >
              <option value="">All codes</option>
              {codeList.map((code) => (
                <option key={code.id} value={code.id}>
                  {code.name}
                </option>
              ))}
            </select>
            <select
              className="select"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by match status"
            >
              <option value="">All statuses</option>
              {matchStatuses.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            {eventId && overview.data?.event && (
              <Link className="btn btn-secondary btn-small" to={`/events/${eventId}`}>
                <Icon name="calendar" size={15} /> Open event
              </Link>
            )}
            <Link className="btn btn-secondary btn-small" to="/live">
              <Icon name="external" size={15} /> Public board
            </Link>
          </div>

          {loading && <SkeletonRows rows={6} columns={6} />}
          {error && <ErrorState message={error} onRetry={reload} />}

          {!loading && !error && eventId && (
            <div className="mb-16">
              <h3 style={{ fontSize: "0.98rem", marginBottom: 10 }}>Standings</h3>
              {standings.length === 0 ? (
                <p className="small muted">
                  No completed matches yet. A match must have a final score and “Completed” status to count.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Team</th>
                        <th className="numeric">P</th>
                        <th className="numeric">W</th>
                        <th className="numeric">D</th>
                        <th className="numeric">L</th>
                        <th className="numeric">Scored</th>
                        <th className="numeric">Conceded</th>
                        <th className="numeric">+/-</th>
                        <th className="numeric">Pts</th>
                      </tr>
                    </thead>
                    <tbody>
                      {standings.map((row) => (
                        <tr key={row.teamId}>
                          <td className="numeric">{row.position}</td>
                          <td className="cell-title">{row.teamName}</td>
                          <td className="numeric">{row.played}</td>
                          <td className="numeric">{row.won}</td>
                          <td className="numeric">{row.drawn}</td>
                          <td className="numeric">{row.lost}</td>
                          <td className="numeric">{row.scored}</td>
                          <td className="numeric">{row.conceded}</td>
                          <td className="numeric">
                            {row.difference > 0 ? "+" : ""}
                            {row.difference}
                          </td>
                          <td className="numeric strong">{row.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <hr className="divider" />
              <h3 style={{ fontSize: "0.98rem", marginBottom: 10 }}>Matches</h3>
            </div>
          )}

          {!loading && !error && matches.length === 0 && (
            <EmptyState
              icon="trophy"
              title="No matches found"
              description="Add a match to an event, then capture the final score."
              action={
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => {
                    setEditing(undefined);
                    setShowForm(true);
                  }}
                >
                  <Icon name="plus" size={16} /> Add match
                </button>
              }
            />
          )}

          {!loading && !error && matches.length > 0 && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Code</th>
                    <th>Stage</th>
                    <th>Home</th>
                    <th className="numeric">Score</th>
                    <th>Away</th>
                    <th>Played</th>
                    <th>Status</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {matches.map((match) => (
                    <tr key={match.id}>
                      <td>
                        <Link to={`/events/${match.event}`} className="cell-title">
                          {match.eventName}
                        </Link>
                      </td>
                      <td>{match.codeName}</td>
                      <td>{match.stage || "—"}</td>
                      <td className="cell-title">{match.homeTeamName}</td>
                      <td className="numeric strong">
                        <div>
                          {match.homeScore ?? "—"} : {match.awayScore ?? "—"}
                        </div>
                        <PeriodBreakdown periods={match.periods} />
                      </td>
                      <td className="cell-title">{match.awayTeamName}</td>
                      <td>{formatDate(match.playedAt)}</td>
                      <td>
                        <StatusPill value={match.status} />
                        {match.status === "live" && match.clock && (
                          <div className="small muted">{match.clock}</div>
                        )}
                      </td>
                      <td className="numeric">
                        <div className="field-row" style={{ justifyContent: "flex-end" }}>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={() => {
                              setEditing(match);
                              setShowForm(true);
                            }}
                          >
                            <Icon name="edit" size={15} /> Result
                          </button>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={() => setDeleteTarget(match)}
                          >
                            <Icon name="trash" size={15} /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {!eventId && allMatches.data && (
          <Pagination page={page} pageSize={25} count={allMatches.data.count} onPageChange={setPage} />
        )}
      </div>

      <div className="notice-strip">
        <Icon name="info" size={17} />
        <span>
          Live scores refresh automatically every 15 seconds while the page is open. Standings use three
          points for a win, one for a draw and zero for a loss. The provisional ratings reference on the
          Events page is not applied until confirmed.
        </span>
      </div>

      {showForm && (
        <MatchFormModal
          match={editing}
          presetEvent={eventId ? Number(eventId) : undefined}
          onClose={() => setShowForm(false)}
          onSaved={() => {
            if (eventId) overview.reload();
            allMatches.reload();
          }}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete match"
          message={`Delete the ${deleteTarget.homeTeamName} vs ${deleteTarget.awayTeamName} fixture? This also removes its result from the standings.`}
          confirmLabel="Delete match"
          danger
          onConfirm={async () => {
            await events.removeMatch(deleteTarget.id);
            notify("Match deleted.");
            if (eventId) overview.reload();
            allMatches.reload();
          }}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
