import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { codes, geography, money, teams } from "../api";
import { useAuth } from "../auth";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { TeamFormModal } from "../components/SportForms";
import { EmptyState, ErrorState, Pagination, SkeletonRows } from "../components/State";
import { StatusPill } from "../components/Status";
import { useAsync, useDebounced } from "../hooks";
import { useToast } from "../toast";
import type { Province, SportingCode, Team } from "../types";

export function TeamsPage() {
  const { admin } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [query, setQuery] = useState("");
  const [codeId, setCodeId] = useState("");
  const [provinceId, setProvinceId] = useState(params.get("provinceId") ?? "");
  const [active, setActive] = useState("");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Team | undefined>();
  const [deleteTarget, setDeleteTarget] = useState<Team | null>(null);
  const [codeList, setCodeList] = useState<SportingCode[]>([]);
  const [provinces, setProvinces] = useState<Province[]>([]);
  const debounced = useDebounced(query);

  const result = useAsync(
    () =>
      teams.list({
        q: debounced,
        codeId: codeId || undefined,
        provinceId: provinceId || undefined,
        active: active || undefined,
        page,
        pageSize: 25,
        sort: "name",
      }),
    [debounced, codeId, provinceId, active, page],
  );

  useEffect(() => {
    void codes.list().then(setCodeList).catch(() => setCodeList([]));
    void geography.provinces().then(setProvinces).catch(() => setProvinces([]));
  }, []);

  const isSuper = admin?.role === "super";

  return (
    <div className="section-stack">
      <PageHeader
        title="Teams"
        subtitle="Teams are registered under a sporting code, then players are added to the team. Each team keeps its own registration and payment status."
        actions={
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              setEditing(undefined);
              setShowForm(true);
            }}
          >
            <Icon name="plus" size={17} /> Register team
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
                placeholder="Search team or code"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                aria-label="Search teams"
              />
            </div>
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
            <select
              className="select"
              value={active}
              onChange={(event) => {
                setActive(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by status"
            >
              <option value="">All statuses</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>

          {result.loading && <SkeletonRows rows={6} columns={5} />}
          {result.error && <ErrorState message={result.error} onRetry={result.reload} />}
          {result.data && result.data.results.length === 0 && (
            <EmptyState
              icon="shield"
              title="No teams match these filters"
              description="A team must be registered under a sporting code. If no codes are available, ask the Super Administrator to add one."
              action={
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => {
                    setEditing(undefined);
                    setShowForm(true);
                  }}
                >
                  <Icon name="plus" size={16} /> Register team
                </button>
              }
            />
          )}
          {result.data && result.data.results.length > 0 && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Team</th>
                    <th>Code</th>
                    <th>Province</th>
                    <th>Players</th>
                    <th>Registration fee</th>
                    <th>Status</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.results.map((team) => (
                    <tr className="clickable" key={team.id} onClick={() => navigate(`/teams/${team.id}`)}>
                      <td>
                        <div className="cell-title">{team.name}</div>
                        <div className="cell-sub">{team.districtName || "No district recorded"}</div>
                      </td>
                      <td>{team.codeName}</td>
                      <td>{team.provinceName}</td>
                      <td className="numeric">{team.playerCount}</td>
                      <td>
                        <div className="amount">{money(team.paidCents)}</div>
                        <div className="cell-sub">
                          {team.feeCents === null ? "Fee not set" : `of ${money(team.feeCents)}`}
                        </div>
                      </td>
                      <td>
                        <StatusPill value={team.active ? "active" : "inactive"} />
                      </td>
                      <td className="numeric">
                        <div className="field-row" style={{ justifyContent: "flex-end" }}>
                          <Link
                            className="btn btn-secondary btn-small"
                            to={`/teams/${team.id}`}
                            onClick={(event) => event.stopPropagation()}
                          >
                            Open
                          </Link>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setEditing(team);
                              setShowForm(true);
                            }}
                          >
                            <Icon name="edit" size={15} />
                          </button>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setDeleteTarget(team);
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
          <Pagination page={page} pageSize={25} count={result.data.count} onPageChange={setPage} />
        )}
      </div>

      <div className="notice-strip">
        <Icon name="info" size={17} />
        <span>Registration order is code → team → player. Team and player fees are tracked separately from membership fees.</span>
      </div>

      {showForm && (
        <TeamFormModal
          team={editing}
          onClose={() => setShowForm(false)}
          onSaved={() => result.reload()}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete team"
          message={`Delete “${deleteTarget.name}”? Players and payments linked to the team must be removed first.`}
          confirmLabel="Delete team"
          danger
          onConfirm={async () => {
            await teams.remove(deleteTarget.id);
            notify("Team deleted.");
            result.reload();
          }}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
