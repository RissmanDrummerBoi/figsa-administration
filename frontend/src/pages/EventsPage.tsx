import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { codes, events, formatDate, geography } from "../api";
import { useAuth } from "../auth";
import { CompetitionReference } from "../components/CompetitionReference";
import { eventStatuses, EventFormModal } from "../components/CompetitionForms";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { EmptyState, ErrorState, Pagination, SkeletonRows } from "../components/State";
import { StatusPill } from "../components/Status";
import { useAsync, useDebounced } from "../hooks";
import { useToast } from "../toast";
import type { GameEvent, Province, SportingCode } from "../types";

export function EventsPage() {
  const { admin } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [provinceId, setProvinceId] = useState("");
  const [codeId, setCodeId] = useState("");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<GameEvent | undefined>();
  const [deleteTarget, setDeleteTarget] = useState<GameEvent | null>(null);
  const [codeList, setCodeList] = useState<SportingCode[]>([]);
  const [provinces, setProvinces] = useState<Province[]>([]);
  const debounced = useDebounced(query);

  const result = useAsync(
    () =>
      events.list({
        q: debounced,
        status: status || undefined,
        provinceId: provinceId || undefined,
        codeId: codeId || undefined,
        page,
        pageSize: 20,
      }),
    [debounced, status, provinceId, codeId, page],
  );

  useEffect(() => {
    void codes.list().then(setCodeList).catch(() => setCodeList([]));
    void geography.provinces().then(setProvinces).catch(() => setProvinces([]));
  }, []);

  const isSuper = admin?.role === "super";

  return (
    <div className="section-stack">
      <PageHeader
        title="Events and competitions"
        subtitle="Plan events, capture fixtures and record results. Standings are calculated from completed matches."
        actions={
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              setEditing(undefined);
              setShowForm(true);
            }}
          >
            <Icon name="plus" size={17} /> Create event
          </button>
        }
      />

      <div className="card">
        <div className="card-body">
          <div className="toolbar">
            <div className="search-box">
              <Icon className="icon" name="search" size={17} />
              <input
                className="input"
                placeholder="Search event name or venue"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                aria-label="Search events"
              />
            </div>
            <select
              className="select"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by status"
            >
              <option value="">All statuses</option>
              {eventStatuses.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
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
            {isSuper && (
              <select
                className="select"
                value={provinceId}
                onChange={(event) => {
                  setProvinceId(event.target.value);
                  setPage(1);
                }}
                aria-label="Filter by province"
              >
                <option value="">All provinces</option>
                {provinces.map((province) => (
                  <option key={province.id} value={province.id}>
                    {province.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {result.loading && <SkeletonRows rows={6} columns={5} />}
          {result.error && <ErrorState message={result.error} onRetry={result.reload} />}
          {result.data && result.data.results.length === 0 && (
            <EmptyState
              icon="calendar"
              title="No events found"
              description="Create an event or competition to start capturing fixtures and results."
              action={
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => {
                    setEditing(undefined);
                    setShowForm(true);
                  }}
                >
                  <Icon name="plus" size={16} /> Create event
                </button>
              }
            />
          )}
          {result.data && result.data.results.length > 0 && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Code</th>
                    <th>Province</th>
                    <th>Dates</th>
                    <th>Matches</th>
                    <th>Status</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.results.map((event) => (
                    <tr className="clickable" key={event.id} onClick={() => navigate(`/events/${event.id}`)}>
                      <td>
                        <div className="cell-title">{event.name}</div>
                        <div className="cell-sub">{event.venue || "Venue not recorded"}</div>
                      </td>
                      <td>{event.codeName || "Multi-code"}</td>
                      <td>{event.provinceName || "National"}</td>
                      <td>
                        <div>{formatDate(event.startDate)}</div>
                        <div className="cell-sub">{event.endDate ? `to ${formatDate(event.endDate)}` : "Single day"}</div>
                      </td>
                      <td className="numeric">{event.matchCount}</td>
                      <td>
                        <StatusPill value={event.status} />
                      </td>
                      <td className="numeric">
                        <div className="field-row" style={{ justifyContent: "flex-end" }}>
                          <Link
                            className="btn btn-secondary btn-small"
                            to={`/events/${event.id}`}
                            onClick={(clickEvent) => clickEvent.stopPropagation()}
                          >
                            Open
                          </Link>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={(clickEvent) => {
                              clickEvent.stopPropagation();
                              setEditing(event);
                              setShowForm(true);
                            }}
                          >
                            <Icon name="edit" size={15} />
                          </button>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={(clickEvent) => {
                              clickEvent.stopPropagation();
                              setDeleteTarget(event);
                            }}
                          >
                            <Icon name="trash" size={15} />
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
        {result.data && (
          <Pagination page={page} pageSize={20} count={result.data.count} onPageChange={setPage} />
        )}
      </div>

      <CompetitionReference />

      {showForm && (
        <EventFormModal
          event={editing}
          onClose={() => setShowForm(false)}
          onSaved={() => result.reload()}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete event"
          message={`Delete “${deleteTarget.name}”? Matches linked to the event must be removed first.`}
          confirmLabel="Delete event"
          danger
          onConfirm={async () => {
            await events.remove(deleteTarget.id);
            notify("Event deleted.");
            result.reload();
          }}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
