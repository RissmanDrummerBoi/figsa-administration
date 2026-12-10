import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { events, formatDate } from "../api";
import { useAuth } from "../auth";
import { MatchFormModal, eventStatuses } from "../components/CompetitionForms";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { ErrorState, LoadingScreen } from "../components/State";
import { StatusPill } from "../components/Status";
import { LiveScoreboard } from "../components/LiveScoreboard";
import { PeriodBreakdown } from "../components/PeriodBreakdown";
import { usePollingAsync } from "../hooks";
import { useToast } from "../toast";
import type { Match } from "../types";

export function EventDetailPage() {
  const params = useParams();
  const id = Number(params.id);
  const navigate = useNavigate();
  const { admin } = useAuth();
  const { notify } = useToast();
  const result = usePollingAsync(() => events.overview(id), [id], 20000);
  const [showMatchForm, setShowMatchForm] = useState(false);
  const [editingMatch, setEditingMatch] = useState<Match | undefined>();
  const [deleteMatch, setDeleteMatch] = useState<Match | null>(null);
  const [deleteEvent, setDeleteEvent] = useState(false);

  if (result.loading) return <LoadingScreen label="Loading event…" />;
  if (result.error) {
    return <ErrorState message={result.error} onRetry={result.reload} title="Event could not be loaded" />;
  }
  if (!result.data) return null;
  const { event, matches, standings } = result.data;
  const statusLabel = eventStatuses.find((item) => item.value === event.status)?.label ?? event.status;

  return (
    <div className="section-stack">
      <PageHeader
        title={event.name}
        subtitle={`${event.codeName || "Multi-code"} · ${event.provinceName || "National"}`}
        actions={
          <>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                setEditingMatch(undefined);
                setShowMatchForm(true);
              }}
            >
              <Icon name="plus" size={16} /> Add match
            </button>
            {admin?.role === "super" && (
              <button className="btn btn-danger" type="button" onClick={() => setDeleteEvent(true)}>
                <Icon name="trash" size={16} /> Delete event
              </button>
            )}
          </>
        }
      />

      <div>
        <Link className="back-link" to="/events">
          <Icon name="arrowLeft" size={15} /> Back to events
        </Link>
        <div className="card card-pad">
          <div className="flex items-center wrap gap-12" style={{ justifyContent: "space-between" }}>
            <div className="flex items-center wrap gap-12">
              <StatusPill value={event.status} label={statusLabel} />
              <span className="small muted">
                {formatDate(event.startDate)}
                {event.endDate ? ` – ${formatDate(event.endDate)}` : ""}
              </span>
              <span className="small muted">{event.venue || "Venue not recorded"}</span>
              <span className="small muted">{matches.length} matches</span>
            </div>
          </div>
          {event.description && (
            <p className="small muted mt-16" style={{ whiteSpace: "pre-wrap" }}>
              {event.description}
            </p>
          )}
        </div>
      </div>

      <LiveScoreboard eventId={event.id} compact />

      <div className="grid grid-2" style={{ alignItems: "start" }}>
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Standings</h2>
              <p>Calculated from completed matches. Three points for a win, one for a draw.</p>
            </div>
          </div>
          <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
            {standings.length === 0 ? (
              <p className="small muted" style={{ padding: "16px 0" }}>
                No completed matches yet. Add a result to calculate standings.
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
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2>Event summary</h2>
              <p>Fixture results feed the standings table.</p>
            </div>
          </div>
          <div className="card-body">
            <dl className="detail-grid">
              <div className="detail-item">
                <dt>Sporting code</dt>
                <dd>{event.codeName || "Multi-code"}</dd>
              </div>
              <div className="detail-item">
                <dt>Province</dt>
                <dd>{event.provinceName || "National"}</dd>
              </div>
              <div className="detail-item">
                <dt>Venue</dt>
                <dd>{event.venue || "—"}</dd>
              </div>
              <div className="detail-item">
                <dt>Status</dt>
                <dd>
                  <StatusPill value={event.status} label={statusLabel} />
                </dd>
              </div>
              <div className="detail-item">
                <dt>Public scoreboard</dt>
                <dd>
                  {event.scoresPublic ? (
                    <>
                      Published · <Link to="/live">open live board</Link>
                    </>
                  ) : (
                    "Not published"
                  )}
                </dd>
              </div>
              <div className="detail-item">
                <dt>Start date</dt>
                <dd>{formatDate(event.startDate)}</dd>
              </div>
              <div className="detail-item">
                <dt>End date</dt>
                <dd>{formatDate(event.endDate)}</dd>
              </div>
            </dl>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-header">
          <div>
            <h2>Fixtures and results</h2>
            <p>Capture the score once the match has been played.</p>
          </div>
          <button
            className="btn btn-secondary btn-small"
            type="button"
            onClick={() => {
              setEditingMatch(undefined);
              setShowMatchForm(true);
            }}
          >
            <Icon name="plus" size={15} /> Add match
          </button>
        </div>
        <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
          {matches.length === 0 ? (
            <p className="small muted" style={{ padding: "16px 0" }}>
              No matches have been added to this event yet.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Stage</th>
                    <th>Home</th>
                    <th className="numeric">Score</th>
                    <th>Away</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {matches.map((match) => (
                    <tr key={match.id}>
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
                              setEditingMatch(match);
                              setShowMatchForm(true);
                            }}
                          >
                            <Icon name="edit" size={15} /> Result
                          </button>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={() => setDeleteMatch(match)}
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
      </section>

      {showMatchForm && (
        <MatchFormModal
          match={editingMatch}
          presetEvent={event.id}
          onClose={() => setShowMatchForm(false)}
          onSaved={() => result.reload()}
        />
      )}

      {deleteMatch && (
        <ConfirmDialog
          title="Delete match"
          message={`Delete the ${deleteMatch.homeTeamName} vs ${deleteMatch.awayTeamName} fixture? This also removes its result from the standings.`}
          confirmLabel="Delete match"
          danger
          onConfirm={async () => {
            await events.removeMatch(deleteMatch.id);
            notify("Match deleted.");
            result.reload();
          }}
          onClose={() => setDeleteMatch(null)}
        />
      )}

      {deleteEvent && (
        <ConfirmDialog
          title="Delete event"
          message={`Delete “${event.name}”? All matches linked to this event must be removed first.`}
          confirmLabel="Delete event"
          danger
          onConfirm={async () => {
            await events.remove(event.id);
            notify("Event deleted.");
            navigate("/events");
          }}
          onClose={() => setDeleteEvent(false)}
        />
      )}
    </div>
  );
}
