import { useState } from "react";
import { Link } from "react-router-dom";
import { events, formatDate, publicScores } from "../api";
import { usePollingAsync } from "../hooks";
import type { LiveMatch } from "../types";
import { Icon } from "./Icon";
import { PeriodBreakdown } from "./PeriodBreakdown";

function timeOf(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function scoreLine(match: LiveMatch) {
  return `${match.homeTeamName} ${match.homeScore ?? 0}, ${match.awayTeamName} ${match.awayScore ?? 0}`;
}

function MatchLink({ match, publicBoard = false }: { match: LiveMatch; publicBoard?: boolean }) {
  const title = (
    <>
      {match.homeTeamName} <span className="muted">v</span> {match.awayTeamName}
    </>
  );
  return (
    <li className="live-list-item">
      <div className="live-list-main">
        {publicBoard ? (
          <span className="live-list-title">{title}</span>
        ) : (
          <Link to={`/events/${match.event}`} className="live-list-title">
            {title}
          </Link>
        )}
        <span className="live-list-meta">
          {match.eventName}
          {match.stage ? ` · ${match.stage}` : ""}
          {match.playedAt ? ` · ${formatDate(match.playedAt)}` : ""}
        </span>
        <PeriodBreakdown periods={match.periods} label={`${match.homeTeamName} period scores`} />
      </div>
      <span className="live-list-score" aria-label={scoreLine(match)}>
        {match.homeScore ?? 0}–{match.awayScore ?? 0}
      </span>
    </li>
  );
}

export function LiveScoreboard({
  eventId,
  compact = false,
  publicBoard = false,
}: {
  eventId?: number;
  compact?: boolean;
  publicBoard?: boolean;
}) {
  const [paused, setPaused] = useState(false);
  const feed = usePollingAsync(
    () => (publicBoard ? publicScores.live(eventId) : events.liveScores(eventId)),
    [eventId, publicBoard],
    15000,
    !paused,
  );
  const data = feed.data;
  const live = data?.live ?? [];
  const headingId = eventId ? "event-live-heading" : "live-heading";

  return (
    <section className="card live-board" aria-labelledby={headingId}>
      <div className="card-header live-board-header">
        <div>
          <h2 id={headingId}>
            <span className={`live-dot${paused ? " paused" : ""}`} aria-hidden="true" />
            Live scores
          </h2>
          <p>
            {data
              ? live.length === 0
                ? "No matches are in progress right now."
                : `${live.length} ${live.length === 1 ? "match" : "matches"} in progress. Scores refresh automatically.`
              : "Matches marked live will appear here."}
          </p>
        </div>
        <div className="live-controls">
          <span className="small muted live-updated">
            {paused
              ? "Auto-refresh paused"
              : feed.lastUpdated
                ? `Updated ${timeOf(feed.lastUpdated.toISOString())}${feed.refreshing ? " · refreshing…" : ""}`
                : "Waiting for scores…"}
          </span>
          <button
            className="btn btn-ghost btn-small"
            type="button"
            onClick={feed.refresh}
            disabled={feed.refreshing || feed.loading}
          >
            <Icon name="refresh" size={15} /> Refresh
          </button>
          <button
            className="btn btn-ghost btn-small"
            type="button"
            aria-pressed={paused}
            onClick={() => setPaused((value) => !value)}
          >
            <Icon name={paused ? "eye" : "clock"} size={15} /> {paused ? "Resume" : "Pause"}
          </button>
        </div>
      </div>

      <div className="card-body">
        {feed.error && (
          <div className="alert alert-error mb-16" role="alert">
            {feed.error}{" "}
            <button className="btn btn-ghost btn-small" type="button" onClick={feed.refresh}>
              Try again
            </button>
          </div>
        )}

        {feed.loading && !data && <p className="small muted">Loading live scores…</p>}

        {!feed.loading && live.length === 0 && (
          <div className="live-empty">
            <span className="live-empty-icon">
              <Icon name="trophy" size={22} />
            </span>
            <div>
              <strong>No live matches</strong>
              <p className="small muted">
                {publicBoard
                  ? "There are no published live matches right now. This board refreshes automatically, so check back during the tournament."
                  : "Open Scores and results, edit a fixture and set its status to Live. The scoreboard updates automatically while this page is open."}
              </p>
            </div>
          </div>
        )}

        {live.length > 0 && (
          <div className="live-grid">
            {live.map((match) => (
              <article className="live-card" key={match.id}>
                <div className="live-card-top">
                  <span className="live-badge">
                    <span className="live-dot" aria-hidden="true" /> Live
                  </span>
                  <span className="live-clock">{match.clock || "In progress"}</span>
                </div>
                {publicBoard ? (
                  <span className="live-event">{match.eventName}</span>
                ) : (
                  <Link to={`/events/${match.event}`} className="live-event">
                    {match.eventName}
                  </Link>
                )}
                <div className="live-card-meta">
                  {[match.stage, match.codeName].filter(Boolean).join(" · ") || "Fixture"}
                </div>
                <div className="live-scoreline" aria-label={scoreLine(match)}>
                  <div className="live-team-row">
                    <span className="live-team-name">{match.homeTeamName}</span>
                    <span className="live-team-score">{match.homeScore ?? 0}</span>
                  </div>
                  <div className="live-team-row">
                    <span className="live-team-name">{match.awayTeamName}</span>
                    <span className="live-team-score">{match.awayScore ?? 0}</span>
                  </div>
                </div>
                <PeriodBreakdown
                  periods={match.periods}
                  label={`${match.homeTeamName} v ${match.awayTeamName} period scores`}
                />
                <div className="live-card-foot">
                  <span>{match.venue || match.provinceName || "Venue not recorded"}</span>
                  <span>Updated {timeOf(match.updatedAt)}</span>
                </div>
              </article>
            ))}
          </div>
        )}

        {!compact && data && (data.recent.length > 0 || data.upcoming.length > 0) && (
          <div className="live-lists">
            {data.recent.length > 0 && (
              <section aria-labelledby={`${headingId}-recent`}>
                <h3 id={`${headingId}-recent`}>Latest results</h3>
                <ul className="live-list">
                  {data.recent.map((match) => (
                    <MatchLink key={match.id} match={match} publicBoard={publicBoard} />
                  ))}
                </ul>
              </section>
            )}
            {data.upcoming.length > 0 && (
              <section aria-labelledby={`${headingId}-upcoming`}>
                <h3 id={`${headingId}-upcoming`}>Upcoming fixtures</h3>
                <ul className="live-list">
                  {data.upcoming.map((match) => (
                    <MatchLink key={match.id} match={match} publicBoard={publicBoard} />
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
