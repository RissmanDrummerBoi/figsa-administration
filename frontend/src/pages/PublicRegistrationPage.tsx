import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { ApiError, money, registrations } from "../api";
import { useAuth } from "../auth";
import { Field } from "../components/Field";
import { Icon } from "../components/Icon";
import { StatusPill } from "../components/Status";
import type {
  PublicReferenceData,
  PublicRegistrationProfile,
  RegistrationKind,
} from "../types";

type Mode = "register" | "status";

const kindOptions: Array<{ value: RegistrationKind; label: string; blurb: string }> = [
  {
    value: "player",
    label: "Player",
    blurb: "An individual player registering for a sporting code.",
  },
  {
    value: "team",
    label: "Team",
    blurb: "A club or team registering to take part in competitions.",
  },
  {
    value: "organisation",
    label: "Organisation",
    blurb: "A club, association or structure registering as an organisation.",
  },
];

function emptyForm() {
  return {
    kind: "player" as RegistrationKind,
    firstName: "",
    lastName: "",
    teamName: "",
    organisationName: "",
    email: "",
    phone: "",
    province: "",
    district: "",
    municipality: "",
    code: "",
    notes: "",
  };
}

function fieldMessage(fields: Record<string, string | string[]>, key: string) {
  const camel = key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  const value = fields[key] ?? fields[camel];
  if (!value) return undefined;
  return Array.isArray(value) ? value[0] : value;
}

function levelText(profile: PublicRegistrationProfile) {
  return profile.level ? profile.levelLabel : "Not yet assigned";
}

function ProfileSummary({ profile }: { profile: PublicRegistrationProfile }) {
  return (
    <div className="registration-profile" aria-live="polite">
      <div className="registration-profile-head">
        <div>
          <span className="small muted">Registration profile</span>
          <h3>{profile.displayName}</h3>
          <span className="small muted">
            {profile.reference} · {profile.kindLabel}
          </span>
        </div>
        <StatusPill value={profile.status} label={profile.statusLabel} />
      </div>
      <dl className="registration-profile-grid">
        <div>
          <dt>Account active</dt>
          <dd>{profile.active ? "Yes, active" : "No, not active"}</dd>
        </div>
        <div>
          <dt>Level</dt>
          <dd>{levelText(profile)}</dd>
        </div>
        <div>
          <dt>Province</dt>
          <dd>{profile.provinceName}</dd>
        </div>
        <div>
          <dt>Sporting code</dt>
          <dd>{profile.codeName || "Not specified"}</dd>
        </div>
        <div>
          <dt>Registration fee</dt>
          <dd>{profile.feeCents === null ? "Not set" : money(profile.feeCents)}</dd>
        </div>
      </dl>
      <p className="small muted registration-profile-note">
        {profile.active
          ? "This profile is active. The level shown is the level assigned by FIGSA."
          : profile.status === "pending"
            ? "This registration is waiting for an administrator to review it and assign a level."
            : "This profile is not currently active. Contact FIGSA if you believe this is incorrect."}
      </p>
    </div>
  );
}

export function PublicRegistrationPage() {
  const { settings } = useAuth();
  const [mode, setMode] = useState<Mode>("register");
  const [referenceData, setReferenceData] = useState<PublicReferenceData | null>(null);
  const [referenceError, setReferenceError] = useState("");
  const [lookupSeed, setLookupSeed] = useState<{ reference: string; contact: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void registrations
      .reference()
      .then((data) => {
        if (!cancelled) setReferenceData(data);
      })
      .catch((error) => {
        if (!cancelled) {
          setReferenceError(
            error instanceof Error ? error.message : "Could not load the registration form.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="public-page">
      <header className="public-header">
        <div className="public-brand">
          <img src="/brand/figsa-logo.jpg" alt="" />
          <div>
            <strong>FIGSA</strong>
            <span>Registration and profiles</span>
          </div>
        </div>
        <div className="field-row">
          <Link className="btn btn-secondary btn-small" to="/live">
            <Icon name="trophy" size={15} /> Live scores
          </Link>
          <Link className="btn btn-secondary btn-small" to="/">
            <Icon name="lock" size={15} /> Administrator sign in
          </Link>
        </div>
      </header>

      <main className="public-main">
        <div className="page-header">
          <div>
            <h1>Register and check your profile</h1>
            <p>
              Players, teams and organisations can register here without an administrator account. After
              registering, use your reference number and contact details to see whether your profile is
              active and which level has been assigned.
            </p>
          </div>
        </div>

        <div className="tabs" role="tablist" aria-label="Registration sections">
          <button
            className={`tab${mode === "register" ? " active" : ""}`}
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            onClick={() => setMode("register")}
          >
            Register
          </button>
          <button
            className={`tab${mode === "status" ? " active" : ""}`}
            type="button"
            role="tab"
            aria-selected={mode === "status"}
            onClick={() => setMode("status")}
          >
            Check profile status
          </button>
        </div>

        {mode === "register" && (
          <RegisterPanel
            referenceData={referenceData}
            referenceError={referenceError}
            standardFees={{
              player: settings.playerRegistrationFeeCents,
              team: settings.teamRegistrationFeeCents,
              organisation: settings.organisationRegistrationFeeCents,
            }}
            onCheckProfile={(reference, contact) => {
              setLookupSeed({ reference, contact });
              setMode("status");
            }}
          />
        )}
        {mode === "status" && <StatusPanel seed={lookupSeed} />}

        <div className="notice-strip">
          <Icon name="info" size={17} />
          <span>
            Registration creates a profile for review. It does not replace an administrator's verification
            of identity, payment or competition eligibility. Personal information is used only for
            registration administration.
          </span>
        </div>
      </main>

      <footer className="public-footer">
        <span>Federation of Indigenous Games South Africa</span>
        <span className="muted">Registration profiles are reviewed by FIGSA administrators.</span>
      </footer>
    </div>
  );
}

function RegisterPanel({
  referenceData,
  referenceError,
  standardFees,
  onCheckProfile,
}: {
  referenceData: PublicReferenceData | null;
  referenceError: string;
  standardFees: Record<RegistrationKind, number>;
  onCheckProfile: (reference: string, contact: string) => void;
}) {
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});
  const [created, setCreated] = useState<PublicRegistrationProfile | null>(null);
  const [createdContact, setCreatedContact] = useState("");

  const districts = useMemo(
    () =>
      referenceData?.districts.filter(
        (district) => String(district.provinceId) === form.province,
      ) ?? [],
    [referenceData, form.province],
  );
  const municipalities = useMemo(
    () =>
      referenceData?.municipalities.filter(
        (municipality) => String(municipality.districtId) === form.district,
      ) ?? [],
    [referenceData, form.district],
  );

  const selectedKind = kindOptions.find((option) => option.value === form.kind)!;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    setCreated(null);
    try {
      const profile = await registrations.create({
        kind: form.kind,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        teamName: form.kind === "team" ? form.teamName.trim() : "",
        organisationName: form.kind === "organisation" ? form.organisationName.trim() : "",
        email: form.email.trim(),
        phone: form.phone.trim(),
        province: form.province ? Number(form.province) : null,
        district: form.district ? Number(form.district) : null,
        municipality: form.municipality ? Number(form.municipality) : null,
        code: form.code ? Number(form.code) : null,
        notes: form.notes.trim(),
      });
      setCreated(profile);
      setCreatedContact(form.email.trim() || form.phone.trim());
      setForm(emptyForm());
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The registration could not be submitted.");
      }
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <section className="card">
        <div className="card-body">
          <div className="registration-success">
            <div className="empty-icon" style={{ background: "var(--accent-soft)", color: "var(--accent-strong)" }}>
              <Icon name="check" size={24} />
            </div>
            <div>
              <h2>Registration received</h2>
              <p>
                Keep your reference number safe. Use it with your email address or phone number to check
                your profile status and level at any time.
              </p>
            </div>
          </div>
          <ProfileSummary profile={created} />
          <div className="field-row mt-16">
            <button className="btn btn-primary" type="button" onClick={() => setCreated(null)}>
              Register another profile
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => onCheckProfile(created.reference, createdContact)}
            >
              Check this profile
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>New registration</h2>
          <p>{selectedKind.blurb}</p>
        </div>
      </div>
      <div className="card-body">
        {referenceError && (
          <div className="alert alert-error mb-16" role="alert">
            <Icon name="alert" size={18} />
            <span>{referenceError}</span>
          </div>
        )}
        {error && (
          <div className="alert alert-error mb-16" role="alert">
            <Icon name="alert" size={18} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(event) => void submit(event)} noValidate>
          <div className="form-grid">
            <Field label="I am registering as" htmlFor="registration-kind" required className="span-2">
              <select
                id="registration-kind"
                className="select"
                value={form.kind}
                onChange={(event) =>
                  setForm({ ...form, kind: event.target.value as RegistrationKind })
                }
              >
                {kindOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label={form.kind === "player" ? "First name" : "Contact first name"}
              htmlFor="registration-first-name"
              required
              error={fieldMessage(fields, "first_name")}
            >
              <input
                id="registration-first-name"
                className="input"
                value={form.firstName}
                onChange={(event) => setForm({ ...form, firstName: event.target.value })}
                autoComplete="given-name"
                required
              />
            </Field>
            <Field
              label={form.kind === "player" ? "Surname" : "Contact surname"}
              htmlFor="registration-last-name"
              required
              error={fieldMessage(fields, "last_name")}
            >
              <input
                id="registration-last-name"
                className="input"
                value={form.lastName}
                onChange={(event) => setForm({ ...form, lastName: event.target.value })}
                autoComplete="family-name"
                required
              />
            </Field>

            {form.kind === "team" && (
              <Field
                label="Team name"
                htmlFor="registration-team-name"
                required
                error={fieldMessage(fields, "team_name")}
                className="span-2"
              >
                <input
                  id="registration-team-name"
                  className="input"
                  value={form.teamName}
                  onChange={(event) => setForm({ ...form, teamName: event.target.value })}
                  required
                />
              </Field>
            )}

            {form.kind === "organisation" && (
              <Field
                label="Organisation name"
                htmlFor="registration-organisation-name"
                required
                error={fieldMessage(fields, "organisation_name")}
                className="span-2"
              >
                <input
                  id="registration-organisation-name"
                  className="input"
                  value={form.organisationName}
                  onChange={(event) => setForm({ ...form, organisationName: event.target.value })}
                  required
                />
              </Field>
            )}

            <Field
              label="Email address"
              htmlFor="registration-email"
              error={fieldMessage(fields, "email")}
              hint="Provide at least one contact method."
            >
              <input
                id="registration-email"
                className="input"
                type="email"
                inputMode="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                autoComplete="email"
              />
            </Field>
            <Field label="Phone number" htmlFor="registration-phone" error={fieldMessage(fields, "phone")}>
              <input
                id="registration-phone"
                className="input"
                inputMode="tel"
                value={form.phone}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
                autoComplete="tel"
              />
            </Field>

            <Field label="Province" htmlFor="registration-province" required error={fieldMessage(fields, "province")}>
              <select
                id="registration-province"
                className="select"
                value={form.province}
                onChange={(event) =>
                  setForm({ ...form, province: event.target.value, district: "", municipality: "" })
                }
                required
              >
                <option value="">Select a province</option>
                {referenceData?.provinces.map((province) => (
                  <option key={province.id} value={province.id}>
                    {province.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="District" htmlFor="registration-district" error={fieldMessage(fields, "district")}>
              <select
                id="registration-district"
                className="select"
                value={form.district}
                onChange={(event) =>
                  setForm({ ...form, district: event.target.value, municipality: "" })
                }
                disabled={!form.province}
              >
                <option value="">Select a district</option>
                {districts.map((district) => (
                  <option key={district.id} value={district.id}>
                    {district.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Municipality"
              htmlFor="registration-municipality"
              error={fieldMessage(fields, "municipality")}
            >
              <select
                id="registration-municipality"
                className="select"
                value={form.municipality}
                onChange={(event) => setForm({ ...form, municipality: event.target.value })}
                disabled={!form.district}
              >
                <option value="">Select a municipality</option>
                {municipalities.map((municipality) => (
                  <option key={municipality.id} value={municipality.id}>
                    {municipality.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Sporting code"
              htmlFor="registration-code"
              error={fieldMessage(fields, "code")}
              hint="Optional. Select the code this profile relates to."
            >
              <select
                id="registration-code"
                className="select"
                value={form.code}
                onChange={(event) => setForm({ ...form, code: event.target.value })}
              >
                <option value="">Not specified</option>
                {referenceData?.codes.map((code) => (
                  <option key={code.id} value={code.id}>
                    {code.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Notes" htmlFor="registration-notes" className="span-2">
              <textarea
                id="registration-notes"
                className="textarea"
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
                placeholder="Anything the administrator should know about this registration"
              />
            </Field>
          </div>

          <div className="registration-fee-note">
            <Icon name="receipt" size={17} />
            <span>
              Standard registration fee: <strong>{money(standardFees[form.kind])}</strong>. Payment is
              recorded by a FIGSA administrator; this form does not take card payments.
            </span>
          </div>

          <div className="field-row mt-16">
            <button className="btn btn-primary" type="submit" disabled={busy || !referenceData}>
              {busy ? "Submitting…" : "Submit registration"}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}

function StatusPanel({ seed }: { seed: { reference: string; contact: string } | null }) {
  const [reference, setReference] = useState(seed?.reference ?? "");
  const [contact, setContact] = useState(seed?.contact ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});
  const [profile, setProfile] = useState<PublicRegistrationProfile | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    setProfile(null);
    try {
      const found = await registrations.lookup(reference.trim(), contact.trim());
      setProfile(found);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The profile could not be found.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>Check profile status</h2>
          <p>Enter the reference number you received and the email or phone number you registered with.</p>
        </div>
      </div>
      <div className="card-body">
        {error && (
          <div className="alert alert-error mb-16" role="alert">
            <Icon name="alert" size={18} />
            <span>{error}</span>
          </div>
        )}
        <form onSubmit={(event) => void submit(event)} noValidate>
          <div className="form-grid">
            <Field
              label="Registration reference"
              htmlFor="lookup-reference"
              required
              error={fieldMessage(fields, "reference")}
            >
              <input
                id="lookup-reference"
                className="input"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="FIG-2026-ABC123"
                autoComplete="off"
                required
              />
            </Field>
            <Field
              label="Email or phone number"
              htmlFor="lookup-contact"
              required
              error={fieldMessage(fields, "contact")}
            >
              <input
                id="lookup-contact"
                className="input"
                value={contact}
                onChange={(event) => setContact(event.target.value)}
                autoComplete="email"
                required
              />
            </Field>
          </div>
          <div className="field-row mt-16">
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? "Checking…" : "Check status"}
            </button>
          </div>
        </form>

        {profile && <ProfileSummary profile={profile} />}
      </div>
    </section>
  );
}
