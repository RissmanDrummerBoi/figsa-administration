import { useMemo, useState } from "react";
import { codes, money } from "../api";
import { useAuth } from "../auth";
import { CodeFormModal, CodeRegistrationModal } from "../components/CodeForms";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { EmptyState, ErrorState, SkeletonRows } from "../components/State";
import { StatusPill } from "../components/Status";
import { useAsync, useDebounced } from "../hooks";
import { useToast } from "../toast";
import type { CodeRegistration, SportingCode } from "../types";

export function CodesPage() {
  const { admin } = useAuth();
  const { notify } = useToast();
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showCodeForm, setShowCodeForm] = useState(false);
  const [editingCode, setEditingCode] = useState<SportingCode | undefined>();
  const [registrationFor, setRegistrationFor] = useState<SportingCode | null>(null);
  const [editingRegistration, setEditingRegistration] = useState<CodeRegistration | undefined>();
  const [deleteCode, setDeleteCode] = useState<SportingCode | null>(null);
  const [deleteRegistration, setDeleteRegistration] = useState<CodeRegistration | null>(null);
  const debounced = useDebounced(query);

  const result = useAsync(() => codes.list(), []);
  const isSuper = admin?.role === "super";

  const filtered = useMemo(() => {
    const list = result.data ?? [];
    const needle = debounced.trim().toLowerCase();
    if (!needle) return list;
    return list.filter(
      (code) =>
        code.name.toLowerCase().includes(needle) || (code.description ?? "").toLowerCase().includes(needle),
    );
  }, [result.data, debounced]);

  const selected = filtered.find((code) => code.id === selectedId) ?? filtered[0] ?? null;

  const refresh = () => {
    result.reload();
  };

  const openCreate = () => {
    setEditingCode(undefined);
    setShowCodeForm(true);
  };

  const openRegister = (code: SportingCode) => {
    setEditingRegistration(undefined);
    setRegistrationFor(code);
  };

  const openEditRegistration = (code: SportingCode, registration: CodeRegistration) => {
    setEditingRegistration(registration);
    setRegistrationFor(code);
  };

  return (
    <div className="section-stack">
      <PageHeader
        title="Sporting codes"
        subtitle="A sporting code is the starting point: codes are registered in a province, then teams and players are captured under them."
        actions={
          isSuper ? (
            <button className="btn btn-primary" type="button" onClick={openCreate}>
              <Icon name="plus" size={17} /> Add code
            </button>
          ) : undefined
        }
      />

      <div className="notice-strip">
        <Icon name="info" size={17} />
        <span>
          National fee amounts are optional. Where a provincial registration sets its own fee, that amount is used for
          teams and players registered there. The R20 membership fee is separate and applies to all provinces.
        </span>
      </div>

      <div className="grid grid-2" style={{ alignItems: "start" }}>
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Code register</h2>
              <p>{result.data ? `${result.data.length} code${result.data.length === 1 ? "" : "s"} available` : "Loading codes"}</p>
            </div>
          </div>
          <div className="card-body">
            <div className="toolbar">
              <div className="search-box">
                <Icon className="icon" name="search" size={17} />
                <input
                  className="input"
                  placeholder="Search codes"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label="Search sporting codes"
                />
              </div>
            </div>

            {result.loading && <SkeletonRows rows={6} columns={2} />}
            {result.error && <ErrorState message={result.error} onRetry={result.reload} />}
            {!result.loading && !result.error && filtered.length === 0 && (
              <EmptyState
                icon="medal"
                title="No sporting codes found"
                description={query ? "Try a different search term." : "Add the first sporting code to get started."}
                action={
                  isSuper ? (
                    <button className="btn btn-primary" type="button" onClick={openCreate}>
                      <Icon name="plus" size={16} /> Add code
                    </button>
                  ) : undefined
                }
              />
            )}

            {filtered.length > 0 && (
              <div className="list" style={{ marginTop: 8 }}>
                {filtered.map((code) => (
                  <button
                    key={code.id}
                    className={`list-item${selected?.id === code.id ? " selected" : ""}`}
                    type="button"
                    onClick={() => setSelectedId(code.id)}
                    style={{ width: "100%", textAlign: "left", background: selected?.id === code.id ? "var(--accent-soft)" : undefined }}
                  >
                    <div className="list-main">
                      <strong>{code.name}</strong>
                      <span>
                        {code.teamCount} team{code.teamCount === 1 ? "" : "s"} · {code.playerCount} player
                        {code.playerCount === 1 ? "" : "s"} · registered in {code.registeredProvinceIds.length} province
                        {code.registeredProvinceIds.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    <StatusPill value={code.active ? "active" : "inactive"} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <section>
          {!selected ? (
            <div className="card card-pad">
              <p className="muted">Select a code to see its provincial registrations and fees.</p>
            </div>
          ) : (
            <div className="section-stack">
              <div className="card">
                <div className="card-header">
                  <div>
                    <h2>{selected.name}</h2>
                    <p>{selected.description || "No description has been captured."}</p>
                  </div>
                  <StatusPill value={selected.active ? "active" : "inactive"} />
                </div>
                <div className="card-body">
                  <dl className="detail-grid">
                    <div className="detail-item">
                      <dt>Affiliation fee (national)</dt>
                      <dd className="amount">{money(selected.affiliationFeeCents)}</dd>
                    </div>
                    <div className="detail-item">
                      <dt>Team fee (national)</dt>
                      <dd className="amount">{money(selected.teamFeeCents)}</dd>
                    </div>
                    <div className="detail-item">
                      <dt>Player fee (national)</dt>
                      <dd className="amount">{money(selected.playerFeeCents)}</dd>
                    </div>
                    <div className="detail-item">
                      <dt>Teams / players</dt>
                      <dd>
                        {selected.teamCount} / {selected.playerCount}
                      </dd>
                    </div>
                  </dl>
                  <div className="field-row mt-16">
                    {isSuper && (
                      <>
                        <button
                          className="btn btn-secondary btn-small"
                          type="button"
                          onClick={() => {
                            setEditingCode(selected);
                            setShowCodeForm(true);
                          }}
                        >
                          <Icon name="edit" size={15} /> Edit code
                        </button>
                        <button className="btn btn-danger btn-small" type="button" onClick={() => setDeleteCode(selected)}>
                          <Icon name="trash" size={15} /> Delete
                        </button>
                      </>
                    )}
                    <button className="btn btn-primary btn-small" type="button" onClick={() => openRegister(selected)}>
                      <Icon name="plus" size={15} /> Register in province
                    </button>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div>
                    <h2>Provincial registrations</h2>
                    <p>Provincial fee overrides take precedence over the national amount.</p>
                  </div>
                </div>
                <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
                  {selected.registrations.length === 0 ? (
                    <p className="small muted" style={{ padding: "16px 0" }}>
                      This code has not been registered in a province yet.
                    </p>
                  ) : (
                    <div className="table-wrap">
                      <table className="data">
                        <thead>
                          <tr>
                            <th>Province</th>
                            <th>Affiliation</th>
                            <th>Team</th>
                            <th>Player</th>
                            <th>Status</th>
                            <th scope="col"><span className="sr-only">Actions</span></th>
                          </tr>
                        </thead>
                        <tbody>
                          {selected.registrations.map((registration) => (
                            <tr key={registration.id}>
                              <td className="cell-title">{registration.provinceName}</td>
                              <td>{money(registration.resolvedAffiliationFeeCents)}</td>
                              <td>{money(registration.resolvedTeamFeeCents)}</td>
                              <td>{money(registration.resolvedPlayerFeeCents)}</td>
                              <td>
                                <StatusPill value={registration.active ? "active" : "inactive"} />
                              </td>
                              <td className="numeric">
                                <div className="field-row" style={{ justifyContent: "flex-end" }}>
                                  <button
                                    className="btn btn-ghost btn-small"
                                    type="button"
                                    onClick={() => openEditRegistration(selected, registration)}
                                  >
                                    <Icon name="edit" size={15} /> Fees
                                  </button>
                                  <button
                                    className="btn btn-ghost btn-small"
                                    type="button"
                                    onClick={() => setDeleteRegistration(registration)}
                                  >
                                    <Icon name="trash" size={15} /> Remove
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
              </div>
            </div>
          )}
        </section>
      </div>

      {showCodeForm && (
        <CodeFormModal
          code={editingCode}
          onClose={() => setShowCodeForm(false)}
          onSaved={() => refresh()}
        />
      )}

      {registrationFor && (
        <CodeRegistrationModal
          code={registrationFor}
          registration={editingRegistration}
          onClose={() => {
            setRegistrationFor(null);
            setEditingRegistration(undefined);
          }}
          onSaved={() => refresh()}
        />
      )}

      {deleteCode && (
        <ConfirmDialog
          title="Delete sporting code"
          message={`Delete “${deleteCode.name}”? Teams and player records linked to this code will prevent deletion.`}
          confirmLabel="Delete code"
          danger
          onConfirm={async () => {
            await codes.remove(deleteCode.id);
            notify("Sporting code deleted.");
            setSelectedId(null);
            refresh();
          }}
          onClose={() => setDeleteCode(null)}
        />
      )}

      {deleteRegistration && (
        <ConfirmDialog
          title="Remove provincial registration"
          message={`Remove ${deleteRegistration.codeName} from ${deleteRegistration.provinceName}? Existing teams and payments are kept.`}
          confirmLabel="Remove registration"
          danger
          onConfirm={async () => {
            await codes.removeRegistration(deleteRegistration.id);
            notify("Provincial registration removed.");
            refresh();
          }}
          onClose={() => setDeleteRegistration(null)}
        />
      )}
    </div>
  );
}
