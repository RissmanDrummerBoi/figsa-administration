import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  ApiError,
  administration,
  auth,
  centsFromRands,
  download,
  formatDate,
  formatDateTime,
  geography,
  money,
  randsFromCents,
  settingsApi,
} from "../api";
import { useAuth } from "../auth";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Field, FormSection } from "../components/Field";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { PageHeader } from "../components/PageHeader";
import { ErrorState, Pagination, SkeletonRows } from "../components/State";
import { StatusPill } from "../components/Status";
import { useAsync, useDebounced } from "../hooks";
import { useToast } from "../toast";
import type { Admin, Province, Settings } from "../types";

function fieldMessage(fields: Record<string, string | string[]>, key: string) {
  const camel = key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  const value = fields[key] ?? fields[camel];
  if (!value) return undefined;
  return Array.isArray(value) ? value[0] : value;
}

type Tab = "organisation" | "administrators" | "audit" | "account";

export function AdminPage() {
  const { admin } = useAuth();
  const [tab, setTab] = useState<Tab>("organisation");
  const isSuper = admin?.role === "super";

  if (!admin) return null;

  if (!isSuper) {
    return (
      <div className="section-stack">
        <PageHeader
          title="System administration"
          subtitle={`Signed in as ${admin.name} · ${admin.provinceName || "Provincial Administrator"}`}
        />
        <div className="notice-strip">
          <Icon name="lock" size={17} />
          <span>
            Organisation settings, administrator accounts and the audit trail are restricted to the Super
            Administrator. You can still change your own password below.
          </span>
        </div>
        <ChangePassword />
      </div>
    );
  }

  return (
    <div className="section-stack">
      <PageHeader
        title="System administration"
        subtitle="Organisation details, administrator accounts, audit trail and account security."
      />

      <div className="tabs" role="tablist" aria-label="Administration sections">
        <button
          className={`tab${tab === "organisation" ? " active" : ""}`}
          type="button"
          role="tab"
          aria-selected={tab === "organisation"}
          onClick={() => setTab("organisation")}
        >
          Organisation
        </button>
        <button
          className={`tab${tab === "administrators" ? " active" : ""}`}
          type="button"
          role="tab"
          aria-selected={tab === "administrators"}
          onClick={() => setTab("administrators")}
        >
          Administrators
        </button>
        <button
          className={`tab${tab === "audit" ? " active" : ""}`}
          type="button"
          role="tab"
          aria-selected={tab === "audit"}
          onClick={() => setTab("audit")}
        >
          Audit trail
        </button>
        <button
          className={`tab${tab === "account" ? " active" : ""}`}
          type="button"
          role="tab"
          aria-selected={tab === "account"}
          onClick={() => setTab("account")}
        >
          Account security
        </button>
      </div>

      {tab === "organisation" && <OrganisationPanel />}
      {tab === "administrators" && <AdministratorsPanel />}
      {tab === "audit" && <AuditPanel />}
      {tab === "account" && <ChangePassword />}
    </div>
  );
}

function OrganisationPanel() {
  const { settings, refresh } = useAuth();
  const { notify } = useToast();
  const [form, setForm] = useState({
    orgName: settings.orgName,
    abbreviation: settings.abbreviation,
    supportEmail: settings.supportEmail,
    supportPhone: settings.supportPhone,
    playerFee: randsFromCents(settings.playerRegistrationFeeCents),
    teamFee: randsFromCents(settings.teamRegistrationFeeCents),
    organisationFee: randsFromCents(settings.organisationRegistrationFeeCents),
  });
  const [fullSettings, setFullSettings] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});

  useEffect(() => {
    void settingsApi
      .get()
      .then((data) => {
        setFullSettings(data);
        setForm({
          orgName: data.orgName,
          abbreviation: data.abbreviation,
          supportEmail: data.supportEmail,
          supportPhone: data.supportPhone,
          playerFee: randsFromCents(data.playerRegistrationFeeCents),
          teamFee: randsFromCents(data.teamRegistrationFeeCents),
          organisationFee: randsFromCents(data.organisationRegistrationFeeCents),
        });
      })
      .catch(() => undefined);
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    try {
      const saved = await settingsApi.update({
        orgName: form.orgName.trim(),
        abbreviation: form.abbreviation.trim(),
        supportEmail: form.supportEmail.trim(),
        supportPhone: form.supportPhone.trim(),
        playerRegistrationFeeCents: centsFromRands(form.playerFee),
        teamRegistrationFeeCents: centsFromRands(form.teamFee),
        organisationRegistrationFeeCents: centsFromRands(form.organisationFee),
      });
      setFullSettings(saved);
      await refresh();
      notify("Organisation settings saved.");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "Settings could not be saved.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="section-stack">
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Organisation details</h2>
            <p>Shown on membership cards and receipts.</p>
          </div>
        </div>
        <div className="card-body">
          {error && (
            <div className="alert alert-error mb-16" role="alert">
              {error}
            </div>
          )}
          <form onSubmit={(event) => void submit(event)} noValidate>
            <div className="form-grid">
              <Field label="Organisation name" htmlFor="org-name" error={fieldMessage(fields, "org_name")} className="span-2">
                <input
                  id="org-name"
                  className="input"
                  value={form.orgName}
                  onChange={(event) => setForm({ ...form, orgName: event.target.value })}
                />
              </Field>
              <Field label="Abbreviation" htmlFor="org-abbreviation" error={fieldMessage(fields, "abbreviation")}>
                <input
                  id="org-abbreviation"
                  className="input"
                  value={form.abbreviation}
                  onChange={(event) => setForm({ ...form, abbreviation: event.target.value })}
                />
              </Field>
              <Field label="Support email" htmlFor="org-email" error={fieldMessage(fields, "support_email")}>
                <input
                  id="org-email"
                  className="input"
                  type="email"
                  value={form.supportEmail}
                  onChange={(event) => setForm({ ...form, supportEmail: event.target.value })}
                />
              </Field>
              <Field label="Support phone" htmlFor="org-phone" error={fieldMessage(fields, "support_phone")}>
                <input
                  id="org-phone"
                  className="input"
                  value={form.supportPhone}
                  onChange={(event) => setForm({ ...form, supportPhone: event.target.value })}
                  inputMode="tel"
                />
              </Field>
              <Field label="Membership fee" htmlFor="org-fee" hint="Fixed at R20 for all provinces. Not editable.">
                <input id="org-fee" className="input" value={money(settings.membershipFeeCents)} readOnly disabled />
              </Field>
              <Field label="Membership term" htmlFor="org-term" hint="Fixed at 12 months. Not editable.">
                <input
                  id="org-term"
                  className="input"
                  value={`${settings.membershipTermMonths} months`}
                  readOnly
                  disabled
                />
              </Field>
              <FormSection>Standard registration fees (rand)</FormSection>
              <Field
                label="Player registration"
                htmlFor="org-player-fee"
                error={fieldMessage(fields, "player_registration_fee_cents")}
                hint="Default when a sporting code does not set a player fee."
              >
                <input
                  id="org-player-fee"
                  className="input"
                  inputMode="decimal"
                  value={form.playerFee}
                  onChange={(event) => setForm({ ...form, playerFee: event.target.value })}
                />
              </Field>
              <Field
                label="Team registration"
                htmlFor="org-team-fee"
                error={fieldMessage(fields, "team_registration_fee_cents")}
                hint="Default when a sporting code does not set a team fee."
              >
                <input
                  id="org-team-fee"
                  className="input"
                  inputMode="decimal"
                  value={form.teamFee}
                  onChange={(event) => setForm({ ...form, teamFee: event.target.value })}
                />
              </Field>
              <Field
                label="Organisation / affiliation registration"
                htmlFor="org-organisation-fee"
                error={fieldMessage(fields, "organisation_registration_fee_cents")}
                hint="Default when a sporting code does not set an affiliation fee."
              >
                <input
                  id="org-organisation-fee"
                  className="input"
                  inputMode="decimal"
                  value={form.organisationFee}
                  onChange={(event) => setForm({ ...form, organisationFee: event.target.value })}
                />
              </Field>
            </div>
            <div className="field-row mt-16">
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? "Saving…" : "Save settings"}
              </button>
              {fullSettings && <span className="small muted">Last updated {formatDateTime(fullSettings.updatedAt)}</span>}
            </div>
          </form>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2>Data backup</h2>
            <p>Download a JSON copy of the organisation database. Treat the file as confidential personal data.</p>
          </div>
          <button
            className="btn btn-secondary btn-small"
            type="button"
            onClick={() => void download("/backup", "figsa-backup.json")}
          >
            <Icon name="download" size={15} /> Download backup
          </button>
        </div>
        <div className="card-body">
          <p className="small muted">
            The backup includes member contact details and identification numbers. Store it securely and delete
            copies that are no longer required.
          </p>
        </div>
      </section>
    </div>
  );
}

function AdministratorsPanel() {
  const { admin: current } = useAuth();
  const { notify } = useToast();
  const result = useAsync(() => administration.admins(), []);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Admin | undefined>();
  const [resetTarget, setResetTarget] = useState<Admin | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Admin | null>(null);

  return (
    <div className="section-stack">
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Administrator accounts</h2>
            <p>One Super Administrator and one or more Provincial Administrators.</p>
          </div>
          <button
            className="btn btn-primary btn-small"
            type="button"
            onClick={() => {
              setEditing(undefined);
              setShowForm(true);
            }}
          >
            <Icon name="plus" size={15} /> Add administrator
          </button>
        </div>
        <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
          {result.loading && <SkeletonRows rows={5} columns={4} />}
          {result.error && <ErrorState message={result.error} onRetry={result.reload} />}
          {result.data && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Province</th>
                    <th>Status</th>
                    <th>Last login</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.map((item) => (
                    <tr key={item.id}>
                      <td className="cell-title">
                        {item.name}
                        {item.id === current?.id ? " (you)" : ""}
                      </td>
                      <td>{item.email}</td>
                      <td>{item.roleLabel}</td>
                      <td>{item.provinceName || "All provinces"}</td>
                      <td>
                        <StatusPill value={item.isActive ? "active" : "inactive"} />
                      </td>
                      <td>{item.lastLogin ? formatDateTime(item.lastLogin) : "Never"}</td>
                      <td className="numeric">
                        <div className="field-row" style={{ justifyContent: "flex-end" }}>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={() => {
                              setEditing(item);
                              setShowForm(true);
                            }}
                          >
                            <Icon name="edit" size={15} /> Edit
                          </button>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={() => setResetTarget(item)}
                          >
                            <Icon name="lock" size={15} /> Password
                          </button>
                          {item.id !== current?.id && (
                            <button
                              className="btn btn-ghost btn-small"
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                            >
                              <Icon name="trash" size={15} /> Delete
                            </button>
                          )}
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

      {showForm && (
        <AdminFormModal
          admin={editing}
          onClose={() => setShowForm(false)}
          onSaved={() => result.reload()}
        />
      )}

      {resetTarget && (
        <ResetPasswordModal
          admin={resetTarget}
          onClose={() => setResetTarget(null)}
          onSaved={() => notify(`Password reset for ${resetTarget.name}.`)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete administrator"
          message={`Delete ${deleteTarget.name} (${deleteTarget.email})? Their audit history is kept.`}
          confirmLabel="Delete administrator"
          danger
          onConfirm={async () => {
            await administration.removeAdmin(deleteTarget.id);
            notify("Administrator deleted.");
            result.reload();
          }}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}

function AdminFormModal({
  admin,
  onClose,
  onSaved,
}: {
  admin?: Admin;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify } = useToast();
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});
  const [form, setForm] = useState({
    name: admin?.name ?? "",
    email: admin?.email ?? "",
    role: admin?.role ?? "provincial",
    province: admin?.province ? String(admin.province) : "",
    isActive: admin?.isActive ?? true,
    password: "",
  });

  useEffect(() => {
    void geography.provinces().then(setProvinces).catch(() => setProvinces([]));
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      email: form.email.trim(),
      role: form.role,
      province: form.role === "provincial" ? Number(form.province) || null : null,
      isActive: form.isActive,
    };
    if (!admin) payload.password = form.password;
    try {
      const saved = admin
        ? await administration.updateAdmin(admin.id, payload)
        : await administration.createAdmin(payload);
      notify(admin ? "Administrator updated." : `Administrator “${saved.name}” created.`);
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The administrator could not be saved.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={admin ? "Edit administrator" : "Add administrator"}
      description="Passwords must meet Django’s configured password requirements."
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="admin-form" disabled={busy}>
            {busy ? "Saving…" : admin ? "Save changes" : "Create administrator"}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error mb-16" role="alert">
          {error}
        </div>
      )}
      <form id="admin-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="form-grid">
          <FormSection>Account</FormSection>
          <Field label="Full name" htmlFor="admin-name" required error={fieldMessage(fields, "name")}>
            <input
              id="admin-name"
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
          </Field>
          <Field label="Email address" htmlFor="admin-email" required error={fieldMessage(fields, "email")}>
            <input
              id="admin-email"
              className="input"
              type="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              required
            />
          </Field>
          <Field label="Role" htmlFor="admin-role" required error={fieldMessage(fields, "role")}>
            <select
              id="admin-role"
              className="select"
              value={form.role}
              onChange={(event) => setForm({ ...form, role: event.target.value as "super" | "provincial" })}
            >
              <option value="provincial">Provincial Administrator</option>
              <option value="super">Super Administrator</option>
            </select>
          </Field>
          {form.role === "provincial" && (
            <Field label="Province" htmlFor="admin-province" required error={fieldMessage(fields, "province")}>
              <select
                id="admin-province"
                className="select"
                value={form.province}
                onChange={(event) => setForm({ ...form, province: event.target.value })}
                required
              >
                <option value="">Select province</option>
                {provinces.map((province) => (
                  <option key={province.id} value={province.id}>
                    {province.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Status" htmlFor="admin-active">
            <label className="checkbox" style={{ paddingTop: 8 }}>
              <input
                id="admin-active"
                type="checkbox"
                checked={form.isActive}
                onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
              />
              Account is active
            </label>
          </Field>
          {!admin && (
            <Field
              label="Initial password"
              htmlFor="admin-password"
              required
              error={fieldMessage(fields, "password")}
              hint="Share this securely. The administrator should change it after signing in."
              className="span-2"
            >
              <input
                id="admin-password"
                className="input"
                type="password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                required
                autoComplete="new-password"
              />
            </Field>
          )}
        </div>
      </form>
    </Modal>
  );
}

function ResetPasswordModal({
  admin,
  onClose,
  onSaved,
}: {
  admin: Admin;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await administration.resetPassword(admin.id, password);
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.fieldError("password") ?? err.message);
      } else {
        setError(err instanceof Error ? err.message : "The password could not be reset.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Reset password for ${admin.name}`}
      description="The administrator will be asked to change this password after signing in."
      onClose={onClose}
      width="narrow"
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="reset-password-form" disabled={busy}>
            {busy ? "Resetting…" : "Reset password"}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error mb-16" role="alert">
          {error}
        </div>
      )}
      <form id="reset-password-form" onSubmit={(event) => void submit(event)} noValidate>
        <Field label="New password" htmlFor="reset-password" required>
          <input
            id="reset-password"
            className="input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            autoComplete="new-password"
          />
        </Field>
        <Field label="Confirm password" htmlFor="reset-confirm" required className="mt-16">
          <input
            id="reset-confirm"
            className="input"
            type="password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            required
            autoComplete="new-password"
          />
        </Field>
      </form>
    </Modal>
  );
}

function AuditPanel() {
  const [query, setQuery] = useState("");
  const [entity, setEntity] = useState("");
  const [page, setPage] = useState(1);
  const debounced = useDebounced(query);
  const result = useAsync(
    () => administration.audit({ q: debounced, entity: entity || undefined, page, pageSize: 25 }),
    [debounced, entity, page],
  );

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Audit trail</h2>
          <p>Recorded changes and sign-in-related actions. Personal data is not duplicated in this log.</p>
        </div>
      </div>
      <div className="card-body">
        <div className="toolbar">
          <div className="search-box">
            <Icon className="icon" name="search" size={17} />
            <input
              className="input"
              placeholder="Search administrator, action or detail"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              aria-label="Search audit trail"
            />
          </div>
          <select
            className="select"
            value={entity}
            onChange={(event) => {
              setEntity(event.target.value);
              setPage(1);
            }}
            aria-label="Filter by record type"
          >
            <option value="">All record types</option>
            <option value="member">Member</option>
            <option value="team">Team</option>
            <option value="player">Player</option>
            <option value="payment">Payment</option>
            <option value="event">Event</option>
            <option value="match">Match</option>
            <option value="administrator">Administrator</option>
            <option value="settings">Settings</option>
          </select>
        </div>

        {result.loading && <SkeletonRows rows={6} columns={4} />}
        {result.error && <ErrorState message={result.error} onRetry={result.reload} />}
        {result.data && result.data.results.length === 0 && (
          <p className="small muted" style={{ padding: "16px 0" }}>
            No audit entries match these filters.
          </p>
        )}
        {result.data && result.data.results.length > 0 && (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Administrator</th>
                  <th>Action</th>
                  <th>Record</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {result.data.results.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatDateTime(entry.createdAt)}</td>
                    <td>{entry.userName || "System"}</td>
                    <td>
                      <span className="pill pill-grey">{entry.action.replace(/_/g, " ")}</span>
                    </td>
                    <td>
                      {entry.entity}
                      {entry.entityId ? ` #${entry.entityId}` : ""}
                    </td>
                    <td>{entry.detail || "—"}</td>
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
    </section>
  );
}

function ChangePassword() {
  const { admin } = useAuth();
  const { notify } = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (next !== confirm) {
      setError("The two new passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await auth.changePassword({ currentPassword: current, newPassword: next });
      setCurrent("");
      setNext("");
      setConfirm("");
      notify("Password changed.");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.fieldError("new_password") ?? err.fieldError("newPassword") ?? err.message);
      } else {
        setError(err instanceof Error ? err.message : "The password could not be changed.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-2" style={{ alignItems: "start" }}>
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Change your password</h2>
            <p>Use a unique password that is not shared with anyone else.</p>
          </div>
        </div>
        <div className="card-body">
          {error && (
            <div className="alert alert-error mb-16" role="alert">
              {error}
            </div>
          )}
          <form onSubmit={(event) => void submit(event)} noValidate>
            <Field label="Current password" htmlFor="current-password" required>
              <input
                id="current-password"
                className="input"
                type="password"
                value={current}
                onChange={(event) => setCurrent(event.target.value)}
                required
                autoComplete="current-password"
              />
            </Field>
            <Field label="New password" htmlFor="new-password" required className="mt-16">
              <input
                id="new-password"
                className="input"
                type="password"
                value={next}
                onChange={(event) => setNext(event.target.value)}
                required
                autoComplete="new-password"
              />
            </Field>
            <Field label="Confirm new password" htmlFor="confirm-password" required className="mt-16">
              <input
                id="confirm-password"
                className="input"
                type="password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                required
                autoComplete="new-password"
              />
            </Field>
            <button className="btn btn-primary mt-16" type="submit" disabled={busy}>
              {busy ? "Changing…" : "Change password"}
            </button>
          </form>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <h2>Your account</h2>
        </div>
        <div className="card-body">
          <dl className="detail-grid">
            <div className="detail-item">
              <dt>Name</dt>
              <dd>{admin?.name}</dd>
            </div>
            <div className="detail-item">
              <dt>Email</dt>
              <dd>{admin?.email}</dd>
            </div>
            <div className="detail-item">
              <dt>Role</dt>
              <dd>{admin?.roleLabel}</dd>
            </div>
            <div className="detail-item">
              <dt>Province</dt>
              <dd>{admin?.provinceName || "All provinces"}</dd>
            </div>
            <div className="detail-item">
              <dt>Account created</dt>
              <dd>{formatDate(admin?.dateJoined)}</dd>
            </div>
            <div className="detail-item">
              <dt>Last sign-in</dt>
              <dd>{admin?.lastLogin ? formatDateTime(admin.lastLogin) : "—"}</dd>
            </div>
          </dl>
          {admin?.mustChangePassword && (
            <div className="alert alert-warning mt-16">
              <Icon name="alert" size={18} />
              <span>Your account is marked for a password change.</span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
