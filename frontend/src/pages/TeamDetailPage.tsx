import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { formatDate, money, players as playerApi, teams } from "../api";
import { useAuth } from "../auth";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { PaymentFormModal } from "../components/PaymentForm";
import { PlayerFormModal, TeamFormModal } from "../components/SportForms";
import { ErrorState, LoadingScreen } from "../components/State";
import { StatusPill } from "../components/Status";
import { useAsync } from "../hooks";
import { useToast } from "../toast";
import type { Player } from "../types";

export function TeamDetailPage() {
  const params = useParams();
  const id = Number(params.id);
  const navigate = useNavigate();
  const { admin } = useAuth();
  const { notify } = useToast();
  const result = useAsync(async () => {
    const [team, players] = await Promise.all([teams.get(id), teams.players(id)]);
    return { team, players };
  }, [id]);

  const [showEdit, setShowEdit] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [showPlayerForm, setShowPlayerForm] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState<Player | undefined>();
  const [deleteTeam, setDeleteTeam] = useState(false);
  const [deletePlayer, setDeletePlayer] = useState<Player | null>(null);

  if (result.loading) return <LoadingScreen label="Loading team…" />;
  if (result.error) {
    return <ErrorState message={result.error} onRetry={result.reload} title="Team could not be loaded" />;
  }
  if (!result.data) return null;
  const { team, players } = result.data;

  return (
    <div className="section-stack">
      <PageHeader
        title={team.name}
        subtitle={`${team.codeName} · ${team.provinceName}`}
        actions={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setShowPayment(true)}>
              <Icon name="receipt" size={16} /> Record payment
            </button>
            <button className="btn btn-secondary" type="button" onClick={() => setShowEdit(true)}>
              <Icon name="edit" size={16} /> Edit team
            </button>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                setEditingPlayer(undefined);
                setShowPlayerForm(true);
              }}
            >
              <Icon name="plus" size={16} /> Add player
            </button>
          </>
        }
      />

      <div>
        <Link className="back-link" to="/teams">
          <Icon name="arrowLeft" size={15} /> Back to teams
        </Link>
        <div className="card card-pad">
          <div className="flex items-center wrap gap-12" style={{ justifyContent: "space-between" }}>
            <div className="flex items-center wrap gap-12">
              <StatusPill value={team.active ? "active" : "inactive"} />
              <StatusPill value={team.feeState} />
              <span className="small muted">Registered {formatDate(team.registeredAt)}</span>
              <span className="small muted">{team.playerCount} players</span>
            </div>
            {admin?.role === "super" && (
              <button className="btn btn-danger btn-small" type="button" onClick={() => setDeleteTeam(true)}>
                <Icon name="trash" size={15} /> Delete team
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-2">
        <section className="card">
          <div className="card-header">
            <h2>Team details</h2>
          </div>
          <div className="card-body">
            <dl className="detail-grid">
              <div className="detail-item">
                <dt>Sporting code</dt>
                <dd>{team.codeName}</dd>
              </div>
              <div className="detail-item">
                <dt>Province</dt>
                <dd>{team.provinceName}</dd>
              </div>
              <div className="detail-item">
                <dt>District</dt>
                <dd>{team.districtName || "—"}</dd>
              </div>
              <div className="detail-item">
                <dt>Municipality</dt>
                <dd>{team.municipalityName || "—"}</dd>
              </div>
              <div className="detail-item">
                <dt>Contact person</dt>
                <dd>{team.contactName || "—"}</dd>
              </div>
              <div className="detail-item">
                <dt>Contact phone</dt>
                <dd>{team.contactPhone || "—"}</dd>
              </div>
              <div className="detail-item">
                <dt>Contact email</dt>
                <dd>{team.contactEmail || "—"}</dd>
              </div>
              <div className="detail-item">
                <dt>Notes</dt>
                <dd>{team.notes || "—"}</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2>Registration fee</h2>
              <p>Team registration is tracked separately from player registration.</p>
            </div>
          </div>
          <div className="card-body">
            <dl className="detail-grid">
              <div className="detail-item">
                <dt>Team fee</dt>
                <dd className="amount">{money(team.feeCents)}</dd>
              </div>
              <div className="detail-item">
                <dt>Paid</dt>
                <dd className="amount">{money(team.paidCents)}</dd>
              </div>
              <div className="detail-item">
                <dt>Outstanding</dt>
                <dd className="amount">
                  {team.feeCents === null ? "—" : money(Math.max(0, team.feeCents - team.paidCents))}
                </dd>
              </div>
            </dl>
            <hr className="divider" />
            <h3 style={{ fontSize: "0.95rem", marginBottom: 8 }}>Payments</h3>
            {team.payments.length === 0 ? (
              <p className="small muted">No payments have been recorded for this team.</p>
            ) : (
              <div className="list">
                {team.payments.map((payment) => (
                  <div className="list-item" key={payment.id}>
                    <div className="list-main">
                      <strong>{payment.receiptNumber}</strong>
                      <span>{formatDate(payment.paidAt)}{payment.voided ? " · voided" : ""}</span>
                    </div>
                    <span className="amount">{money(payment.amountCents)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-header">
          <div>
            <h2>Players</h2>
            <p>Players registered within this team.</p>
          </div>
          <button
            className="btn btn-secondary btn-small"
            type="button"
            onClick={() => {
              setEditingPlayer(undefined);
              setShowPlayerForm(true);
            }}
          >
            <Icon name="plus" size={15} /> Add player
          </button>
        </div>
        <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
          {players.length === 0 ? (
            <p className="small muted" style={{ padding: "16px 0" }}>
              No players have been registered for this team yet.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Player</th>
                    <th>Gender</th>
                    <th>Date of birth</th>
                    <th>Fee</th>
                    <th>Status</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {players.map((player) => (
                    <tr key={player.id}>
                      <td>
                        <div className="cell-title">
                          {player.firstName} {player.lastName}
                        </div>
                        <div className="cell-sub">{player.idNumber || player.phone || "No contact recorded"}</div>
                      </td>
                      <td>{player.gender ? player.gender.replace(/_/g, " ") : "—"}</td>
                      <td>{formatDate(player.dateOfBirth)}</td>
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
                              setEditingPlayer(player);
                              setShowPlayerForm(true);
                            }}
                          >
                            <Icon name="edit" size={15} /> Edit
                          </button>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={() => setDeletePlayer(player)}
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

      {showEdit && <TeamFormModal team={team} onClose={() => setShowEdit(false)} onSaved={() => result.reload()} />}

      {showPayment && (
        <PaymentFormModal
          preset={{
            category: "team_registration",
            team: team.id,
            amountCents: team.feeCents === null ? null : Math.max(0, team.feeCents - team.paidCents),
          }}
          onClose={() => setShowPayment(false)}
          onSaved={() => result.reload()}
        />
      )}

      {showPlayerForm && (
        <PlayerFormModal
          player={editingPlayer}
          presetTeam={team.id}
          onClose={() => setShowPlayerForm(false)}
          onSaved={() => result.reload()}
        />
      )}

      {deleteTeam && (
        <ConfirmDialog
          title="Delete team"
          message={`Delete “${team.name}”? Players and payments linked to the team must be removed first.`}
          confirmLabel="Delete team"
          danger
          onConfirm={async () => {
            await teams.remove(team.id);
            notify("Team deleted.");
            navigate("/teams");
          }}
          onClose={() => setDeleteTeam(false)}
        />
      )}

      {deletePlayer && (
        <ConfirmDialog
          title="Delete player"
          message={`Delete ${deletePlayer.firstName} ${deletePlayer.lastName}? Payment history linked to the player must be removed first.`}
          confirmLabel="Delete player"
          danger
          onConfirm={async () => {
            await playerApi.remove(deletePlayer.id);
            notify("Player deleted.");
            result.reload();
          }}
          onClose={() => setDeletePlayer(null)}
        />
      )}
    </div>
  );
}
