import { useState } from "react";
import type { FormEvent } from "react";
import { ApiError, formatDateTime, money, registrations } from "../api";
import { useAuth } from "../auth";
import { Field } from "../components/Field";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { PageHeader } from "../components/PageHeader";
import { EmptyState, ErrorState, Pagination, SkeletonRows } from "../components/State";
import { StatusPill } from "../components/Status";
import { useAsync, useDebounced } from "../hooks";
import { useToast } from "../toast";
import type { Registration, RegistrationLevel, RegistrationStatus } from "../types";

const levelOptions: Array<{ value: RegistrationLevel; label: string }> = [
  { value: "", label: "Not yet assigned" },
  { value: "national", label: "National" },
  { value: "provincial", label: "Provincial" },
  { value: "districts", label: "Districts" },
  { value: "municipality", label: "Municipality" },
  { value: "cluster", label: "Cluster" },
  { value: "local", label: "Local" },
  { value: "village", label: "Village" },
  { value: "admin_level", label: "Admin Level" },
];

const statusOptions: Array<{ value: RegistrationStatus; label: string }> = [
  { value: "pending", label: "Pending review" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "rejected", label: "Rejected" },
];

export function RegistrationsPage() {
  const { admin } = useAuth();
  const { notify } = useToast();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [level, setLevel] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Registration | null>(null);
  const debounced = useDebounced(query);
  const isSuper = admin?.role === "super";

  const result = useAsync(
    () =>
      registrations.list({
        q: debounced,
        kind: kind || undefined,
        status: status || undefined,
        level: level || undefined,
        page,
        pageSize: 25,
      }),
    [debounced, kind, status, level, page],
  );

  return (
    <div className="section-stack">
      <PageHeader
        title="Registration profiles"
        subtitle="Public player, team and organisation registrations. Review each profile, set its competition level and activate or deactivate it."
      />

      <div className="card">
        <div className="card-body">
          <div className="toolbar">
            <div className="search-box">
              <Icon className="icon" name="search" size={17} />
              <input
                className="input"
                placeholder="Search reference, name or contact"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                aria-label="Search registration profiles"
              />
            </div>
            <select
              className="select"
              value={kind}
              onChange={(event) => {
                setKind(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by registration kind"
            >
              <option value="">All types</option>
              <option value="player">Players</option>
              <option value="team">Teams</option>
              <option value="organisation">Organisations</option>
            </select>
            <select
              className="select"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by registration status"
            >
              <option value="">All statuses</option>
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              className="select"
              value={level}
              onChange={(event) => {
                setLevel(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by level"
            >
              <option value="">All levels</option>
              {levelOptions
                .filter((option) => option.value)
                .map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
            </select>
          </div>

          {result.loading && <SkeletonRows rows={6} columns={6} />}
          {result.error && <ErrorState message={result.error} onRetry={result.reload} />}
          {result.data && result.data.results.length === 0 && (
            <EmptyState
              icon="users"
              title="No registration profiles match these filters"
              description="Profiles submitted on the public registration page will appear here for review."
            />
          )}
          {result.data && result.data.results.length > 0 && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Profile</th>
                    <th>Type</th>
                    <th>Province</th>
                    <th>Level</th>
                    <th>Status</th>
                    <th>Submitted</th>
                    <th scope="col">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.results.map((registration) => (
                    <tr key={registration.id}>
                      <td>
                        <div className="cell-title">{registration.displayName}</div>
                        <div className="cell-sub">{registration.reference}</div>
                      </td>
                      <td>{registration.kindLabel}</td>
                      <td>{registration.provinceName}</td>
                      <td>{registration.levelLabel || "Not assigned"}</td>
                      <td>
                        <StatusPill value={registration.status} label={registration.statusLabel} />
                      </td>
                      <td>{formatDateTime(registration.createdAt)}</td>
                      <td className="numeric">
                        <button
                          className="btn btn-secondary btn-small"
                          type="button"
                          onClick={() => setEditing(registration)}
                        >
                          <Icon name="edit" size={15} /> Review
                        </button>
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
        <span>
          Public registrations are profiles for review, not automatic membership or team records.
          {isSuper
            ? " The standard registration fees are configured under System administration → Organisation."
            : " Your access is limited to registrations in your own province."}
        </span>
      </div>

      {editing && (
        <ReviewRegistrationModal
          registration={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            notify("Registration profile updated.");
            setEditing(null);
            result.reload();
          }}
        />
      )}
    </div>
  );
}

function ReviewRegistrationModal({
  registration,
  onClose,
  onSaved,
}: {
  registration: Registration;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [status, setStatus] = useState<RegistrationStatus>(registration.status);
  const [level, setLevel] = useState<RegistrationLevel>(registration.level);
  const [reviewNotes, setReviewNotes] = useState(registration.reviewNotes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    try {
      await registrations.update(registration.id, { status, level, reviewNotes });
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The registration could not be updated.");
      }
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Review registration profile"
      description={`${registration.reference} · ${registration.displayName}`}
      onClose={onClose}
      width="wide"
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="registration-review-form" disabled={busy}>
            {busy ? "Saving…" : "Save review"}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error mb-16" role="alert">
          <Icon name="alert" size={18} />
          <span>{error}</span>
        </div>
      )}
      <form id="registration-review-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="form-grid">
          <Field label="Type">
            <input className="input" value={registration.kindLabel} readOnly disabled />
          </Field>
          <Field label="Registration fee">
            <input className="input" value={money(registration.feeCents)} readOnly disabled />
          </Field>
          <Field label="Contact">
            <input
              className="input"
              value={[registration.email, registration.phone].filter(Boolean).join(" · ") || "No contact recorded"}
              readOnly
              disabled
            />
          </Field>
          <Field label="Province">
            <input className="input" value={registration.provinceName} readOnly disabled />
          </Field>
          {registration.teamName && (
            <Field label="Team name">
              <input className="input" value={registration.teamName} readOnly disabled />
            </Field>
          )}
          {registration.organisationName && (
            <Field label="Organisation name">
              <input className="input" value={registration.organisationName} readOnly disabled />
            </Field>
          )}
          {registration.codeName && (
            <Field label="Sporting code">
              <input className="input" value={registration.codeName} readOnly disabled />
            </Field>
          )}
          <Field label="Status" htmlFor="review-status" error={fieldMessage(fields, "status")}>
            <select
              id="review-status"
              className="select"
              value={status}
              onChange={(event) => setStatus(event.target.value as RegistrationStatus)}
            >
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Competition level"
            htmlFor="review-level"
            error={fieldMessage(fields, "level")}
            hint="Shown to the registrant when they check their profile."
          >
            <select
              id="review-level"
              className="select"
              value={level}
              onChange={(event) => setLevel(event.target.value as RegistrationLevel)}
            >
              {levelOptions.map((option) => (
                <option key={option.value || "none"} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Applicant notes" className="span-2">
            <textarea className="textarea" value={registration.notes} readOnly disabled />
          </Field>
          <Field
            label="Review notes"
            htmlFor="review-notes"
            className="span-2"
            error={fieldMessage(fields, "review_notes")}
          >
            <textarea
              id="review-notes"
              className="textarea"
              value={reviewNotes}
              onChange={(event) => setReviewNotes(event.target.value)}
              placeholder="Internal notes about this review"
            />
          </Field>
        </div>
        {registration.reviewedAt && (
          <p className="small muted mt-16">
            Last reviewed {formatDateTime(registration.reviewedAt)}
            {registration.reviewedByName ? ` by ${registration.reviewedByName}` : ""}.
          </p>
        )}
      </form>
    </Modal>
  );
}

function fieldMessage(fields: Record<string, string | string[]>, key: string) {
  const camel = key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  const value = fields[key] ?? fields[camel];
  if (!value) return undefined;
  return Array.isArray(value) ? value[0] : value;
}
