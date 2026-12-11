import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, centsFromRands, codes, geography, randsFromCents } from "../api";
import { useAuth } from "../auth";
import { useToast } from "../toast";
import type { CodeRegistration, Province, SportingCode } from "../types";
import { Field, FormSection } from "./Field";
import { Modal } from "./Modal";

function fieldMessage(fields: Record<string, string | string[]>, key: string) {
  const camel = key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  const value = fields[key] ?? fields[camel];
  if (!value) return undefined;
  return Array.isArray(value) ? value[0] : value;
}

/* ------------------------------------------------------------------ codes */

export function CodeFormModal({
  code,
  onClose,
  onSaved,
}: {
  code?: SportingCode;
  onClose: () => void;
  onSaved: (code: SportingCode) => void;
}) {
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});
  const [form, setForm] = useState({
    name: code?.name ?? "",
    description: code?.description ?? "",
    affiliation: randsFromCents(code?.affiliationFeeCents),
    team: randsFromCents(code?.teamFeeCents),
    player: randsFromCents(code?.playerFeeCents),
    active: code?.active ?? true,
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      affiliationFeeCents: centsFromRands(form.affiliation),
      teamFeeCents: centsFromRands(form.team),
      playerFeeCents: centsFromRands(form.player),
      active: form.active,
    };
    try {
      const saved = code ? await codes.update(code.id, payload) : await codes.create(payload);
      notify(code ? "Sporting code updated." : `Sporting code “${saved.name}” added.`);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The code could not be saved.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={code ? "Edit sporting code" : "Add a sporting code"}
      description="National fee amounts are optional. Leave a fee blank when it is not set, and set it per province when needed."
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="code-form" disabled={busy}>
            {busy ? "Saving…" : code ? "Save changes" : "Add code"}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error mb-16" role="alert">
          {error}
        </div>
      )}
      <form id="code-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="form-grid">
          <Field label="Code name" htmlFor="code-name" required error={fieldMessage(fields, "name")} className="span-2">
            <input
              id="code-name"
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
          </Field>
          <Field label="Description" htmlFor="code-description" error={fieldMessage(fields, "description")} className="span-2">
            <textarea
              id="code-description"
              className="textarea"
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              placeholder="Short description of the code or game"
            />
          </Field>
          <FormSection>National fee amounts (rand)</FormSection>
          <Field
            label="Affiliation fee"
            htmlFor="code-affiliation"
            error={fieldMessage(fields, "affiliation_fee_cents")}
            hint="Optional. Falls back to the standard organisation fee when blank."
          >
            <input
              id="code-affiliation"
              className="input"
              inputMode="decimal"
              value={form.affiliation}
              onChange={(event) => setForm({ ...form, affiliation: event.target.value })}
              placeholder="Not set"
            />
          </Field>
          <Field
            label="Team registration fee"
            htmlFor="code-team-fee"
            error={fieldMessage(fields, "team_fee_cents")}
            hint="Optional. Falls back to the standard team fee when blank."
          >
            <input
              id="code-team-fee"
              className="input"
              inputMode="decimal"
              value={form.team}
              onChange={(event) => setForm({ ...form, team: event.target.value })}
              placeholder="Not set"
            />
          </Field>
          <Field
            label="Player registration fee"
            htmlFor="code-player-fee"
            error={fieldMessage(fields, "player_fee_cents")}
            hint="Optional. Falls back to the standard player fee when blank."
          >
            <input
              id="code-player-fee"
              className="input"
              inputMode="decimal"
              value={form.player}
              onChange={(event) => setForm({ ...form, player: event.target.value })}
              placeholder="Not set"
            />
          </Field>
          <Field label="Status" htmlFor="code-active">
            <label className="checkbox" style={{ paddingTop: 8 }}>
              <input
                id="code-active"
                type="checkbox"
                checked={form.active}
                onChange={(event) => setForm({ ...form, active: event.target.checked })}
              />
              Code is active
            </label>
          </Field>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------- code registration fees */

export function CodeRegistrationModal({
  code,
  registration,
  onClose,
  onSaved,
}: {
  code: SportingCode;
  registration?: CodeRegistration;
  onClose: () => void;
  onSaved: (registration: CodeRegistration) => void;
}) {
  const { admin } = useAuth();
  const { notify } = useToast();
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});
  const [form, setForm] = useState({
    province: String(registration?.province ?? admin?.province ?? ""),
    affiliation: randsFromCents(registration?.affiliationFeeCents),
    team: randsFromCents(registration?.teamFeeCents),
    player: randsFromCents(registration?.playerFeeCents),
    active: registration?.active ?? true,
  });

  useEffect(() => {
    void geography
      .provinces()
      .then((rows) => {
        setProvinces(rows);
        if (!registration && admin?.role === "provincial" && admin.province) {
          setForm((current) => ({ ...current, province: String(admin.province) }));
        }
      })
      .catch(() => setProvinces([]));
  }, [admin, registration]);

  const isProvincial = admin?.role === "provincial";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const payload = {
      code: code.id,
      province: Number(form.province),
      affiliationFeeCents: centsFromRands(form.affiliation),
      teamFeeCents: centsFromRands(form.team),
      playerFeeCents: centsFromRands(form.player),
      active: form.active,
    };
    try {
      const saved = registration
        ? await codes.updateRegistration(registration.id, payload)
        : await codes.register(payload);
      notify(registration ? "Provincial fee settings updated." : `${code.name} registered in the province.`);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The code could not be registered.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={registration ? "Edit provincial registration" : "Register code in a province"}
      description={`${code.name}. Leave a provincial fee blank to inherit the national amount.`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="registration-form" disabled={busy}>
            {busy ? "Saving…" : registration ? "Save changes" : "Register code"}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error mb-16" role="alert">
          {error}
        </div>
      )}
      <form id="registration-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="form-grid">
          <Field label="Province" htmlFor="registration-province" required error={fieldMessage(fields, "province")}>
            <select
              id="registration-province"
              className="select"
              value={form.province}
              onChange={(event) => setForm({ ...form, province: event.target.value })}
              disabled={isProvincial || Boolean(registration)}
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
          <Field label="Status" htmlFor="registration-active">
            <label className="checkbox" style={{ paddingTop: 8 }}>
              <input
                id="registration-active"
                type="checkbox"
                checked={form.active}
                onChange={(event) => setForm({ ...form, active: event.target.checked })}
              />
              Active in this province
            </label>
          </Field>
          <FormSection>Provincial fee overrides (rand)</FormSection>
          <Field label="Affiliation fee" htmlFor="registration-affiliation" error={fieldMessage(fields, "affiliation_fee_cents")} hint="Blank inherits the national fee.">
            <input
              id="registration-affiliation"
              className="input"
              inputMode="decimal"
              value={form.affiliation}
              onChange={(event) => setForm({ ...form, affiliation: event.target.value })}
              placeholder="Inherit national"
            />
          </Field>
          <Field label="Team registration fee" htmlFor="registration-team" error={fieldMessage(fields, "team_fee_cents")} hint="Blank inherits the national fee.">
            <input
              id="registration-team"
              className="input"
              inputMode="decimal"
              value={form.team}
              onChange={(event) => setForm({ ...form, team: event.target.value })}
              placeholder="Inherit national"
            />
          </Field>
          <Field label="Player registration fee" htmlFor="registration-player" error={fieldMessage(fields, "player_fee_cents")} hint="Blank inherits the national fee.">
            <input
              id="registration-player"
              className="input"
              inputMode="decimal"
              value={form.player}
              onChange={(event) => setForm({ ...form, player: event.target.value })}
              placeholder="Inherit national"
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
