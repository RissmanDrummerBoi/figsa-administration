import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { codes, geography, money, players, teams } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { PlayerFormModal } from "../components/SportForms";
import { EmptyState, ErrorState, Pagination, SkeletonRows } from "../components/State";
import { StatusPill } from "../components/Status";
import { useAsync, useDebounced } from "../hooks";
import { useToast } from "../toast";
import { useAuth } from "../auth";
import type { Player, Province, SportingCode, Team } from "../types";

export function PlayersPage() {
  const { admin } = useAuth();
  const { notify } = useToast();
  const [params] = useSearchParams();
  const [query, setQuery] = useState("");
  const [teamId, setTeamId] = useState(params.get("teamId") ?? "");
  const [codeId, setCodeId] = useState("");
  const [provinceId, setProvinceId] = useState("");
  const [active, setActive] = useState("");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Player | undefined>();
  const [deleteTarget, setDeleteTarget] = useState<Player | null>(null);
  const [teamList, setTeamList] = useState<Team[]>([]);
  const [codeList, setCodeList] = useState<SportingCode[]>([]);
  const [provinces, setProvinces] = useState<Province[]>([]);
  const debounced = useDebounced(query);

  const result = useAsync(
    () =>
      players.list({
        q: debounced,
        teamId: teamId || undefined,
        codeId: codeId || undefined,
        provinceId: provinceId || undefined,
        active: active || undefined,
        page,
        pageSize: 25,
      }),
    [debounced, teamId, codeId, provinceId, active, page],
  );

  useEffect(() => {
    void teams.list({ pageSize: 200, sort: "name" }).then((rows) => setTeamList(rows.results)).catch(() => setTeamList([]));
    void codes.list().then(setCodeList).catch(() => setCodeList([]));
    void geography.provinces().then(setProvinces).catch(() => setProvinces([]));
  }, []);

  const isSuper = admin?.role === "super";

  return (
    <div className="section-stack">
      <PageHeader
        title="Players"
        subtitle="Players are registered within a team. Their registration fee, payment status and active status are tracked separately."
        actions={
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              setEditing(undefined);
              setShowForm(true);
            }}
          >
            <Icon name="plus" size={17} /> Register player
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
                placeholder="Search player name or identification"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                aria-label="Search players"
              />
            </div>
            <select
              className="select"
              value={teamId}
              onChange={(event) => {
                setTeamId(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by team"
            >
              <option value="">All teams</option>
              {teamList.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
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
              icon="user"
              title="No players match these filters"
              description="A team must exist before a player can be registered. Use the Teams section to register a team first."
              action={
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => {
                    setEditing(undefined);
                    setShowForm(true);
                  }}
                >
                  <Icon name="plus" size={16} /> Register player
                </button>
              }
            />
          )}
          {result.data && result.data.results.length > 0 && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Player</th>
                    <th>Team</th>
                    <th>Code</th>
                    <th>Province</th>
                    <th>Registration fee</th>
                    <th>Status</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.results.map((player) => (
                    <tr key={player.id}>
                      <td>
                        <div className="cell-title">
                          {player.firstName} {player.lastName}
                        </div>
                        <div className="cell-sub">{player.idNumber || player.phone || "No identification recorded"}</div>
                      </td>
                      <td>
                        <Link to={`/teams/${player.team}`} className="cell-title">
                          {player.teamName}
                        </Link>
                      </td>
                      <td>{player.codeName}</td>
                      <td>{player.provinceName}</td>
                      <td>
                        <div className="amount">{money(player.paidCents)}</div>
                        <div className="cell-sub">
                          {player.feeCents === null ? "Fee not set" : `of ${money(player.feeCents)}`}
                        </div>
                      </td>
                      <td>
                        <StatusPill value={player.active ? "active" : "inactive"} />
                      </td>
                      <td className="numeric">
                        <div className="field-row" style={{ justifyContent: "flex-end" }}>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={() => {
                              setEditing(player);
                              setShowForm(true);
                            }}
                          >
                            <Icon name="edit" size={15} /> Edit
                          </button>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={() => setDeleteTarget(player)}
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
        {result.data && (
          <Pagination page={page} pageSize={25} count={result.data.count} onPageChange={setPage} />
        )}
      </div>

      <div className="notice-strip">
        <Icon name="info" size={17} />
        <span>Player registration sits under a team, which sits under a sporting code. Payment records are never edited; void the original payment instead.</span>
      </div>

      {showForm && (
        <PlayerFormModal
          player={editing}
          onClose={() => setShowForm(false)}
          onSaved={() => result.reload()}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete player"
          message={`Delete ${deleteTarget.firstName} ${deleteTarget.lastName}? Payments linked to the player must be removed first.`}
          confirmLabel="Delete player"
          danger
          onConfirm={async () => {
            await players.remove(deleteTarget.id);
            notify("Player deleted.");
            result.reload();
          }}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
