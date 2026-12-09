import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, centsFromRands, codes, geography, players, randsFromCents, teams } from "../api";
import { useAuth } from "../auth";
import { useToast } from "../toast";
import type { District, Municipality, Player, Province, SportingCode, Team } from "../types";
import { Field, FormSection } from "./Field";
import { Modal } from "./Modal";

function fieldMessage(fields: Record<string, string | string[]>, key: string) {
  const camel = key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  const value = fields[key] ?? fields[camel];
  if (!value) return undefined;
  return Array.isArray(value) ? value[0] : value;
}

const genders = [
  { value: "", label: "Not specified" },
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
  { value: "undisclosed", label: "Prefer not to say" },
];

/* ------------------------------------------------------------------ teams */

export function TeamFormModal({
  team,
  presetCode,
  onClose,
  onSaved,
}: {
  team?: Team;
  presetCode?: number;
  onClose: () => void;
  onSaved: (team: Team) => void;
}) {
  const { admin } = useAuth();
  const { notify } = useToast();
  const [codeList, setCodeList] = useState<SportingCode[]>([]);
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});
  const [form, setForm] = useState({
    name: team?.name ?? "",
    code: String(team?.code ?? presetCode ?? ""),
    province: String(team?.province ?? admin?.province ?? ""),
    district: team?.district ? String(team.district) : "",
    municipality: team?.municipality ? String(team.municipality) : "",
    contactName: team?.contactName ?? "",
    contactPhone: team?.contactPhone ?? "",
    contactEmail: team?.contactEmail ?? "",
    fee: randsFromCents(team?.feeCents),
    active: team?.active ?? true,
    notes: team?.notes ?? "",
  });

  const isProvincial = admin?.role === "provincial";

  useEffect(() => {
    void codes.list().then(setCodeList).catch(() => setCodeList([]));
    void geography.provinces().then(setProvinces).catch(() => setProvinces([]));
  }, []);

  useEffect(() => {
    if (!form.province) {
      setDistricts([]);
      return;
    }
    let active = true;
    void geography
      .districts({ provinceId: form.province })
      .then((rows) => {
        if (active) setDistricts(rows);
      })
      .catch(() => {
        if (active) setDistricts([]);
      });
    return () => {
      active = false;
    };
  }, [form.province]);

  useEffect(() => {
    if (!form.district) {
      setMunicipalities([]);
      return;
    }
    let active = true;
    void geography
      .municipalities({ districtId: form.district })
      .then((rows) => {
        if (active) setMunicipalities(rows);
      })
      .catch(() => {
        if (active) setMunicipalities([]);
      });
    return () => {
      active = false;
    };
  }, [form.district]);

  const availableCodes = useMemo(() => {
    if (!form.province) return codeList;
    if (isProvincial) return codeList;
    return codeList.filter((code) => code.registeredProvinceIds.includes(Number(form.province)));
  }, [codeList, form.province, isProvincial]);

  const update = (key: keyof typeof form, value: string | boolean) => {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === "province") {
        next.district = "";
        next.municipality = "";
        if (!next.code) next.code = "";
      }
      if (key === "district") next.municipality = "";
      return next;
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const payload = {
      name: form.name.trim(),
      code: Number(form.code),
      province: Number(form.province),
      district: form.district ? Number(form.district) : null,
      municipality: form.municipality ? Number(form.municipality) : null,
      contactName: form.contactName.trim(),
      contactPhone: form.contactPhone.trim(),
      contactEmail: form.contactEmail.trim(),
      feeCents: centsFromRands(form.fee),
      active: form.active,
      notes: form.notes.trim(),
    };
    try {
      const saved = team ? await teams.update(team.id, payload) : await teams.create(payload);
      notify(team ? "Team updated." : `Team “${saved.name}” registered.`);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The team could not be saved.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={team ? "Edit team" : "Register a team"}
      description="A team is registered under a sporting code, then players are added to the team."
      onClose={onClose}
      width="wide"
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="team-form" disabled={busy}>
            {busy ? "Saving…" : team ? "Save changes" : "Register team"}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error mb-16" role="alert">
          {error}
        </div>
      )}
      <form id="team-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="form-grid">
          <FormSection>Team and code</FormSection>
          <Field label="Team name" htmlFor="team-name" required error={fieldMessage(fields, "name")}>
            <input
              id="team-name"
              className="input"
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              required
            />
          </Field>
          <Field
            label="Sporting code"
            htmlFor="team-code"
            required
            error={fieldMessage(fields, "code")}
            hint={form.province && availableCodes.length === 0 ? "No codes are registered in this province yet." : undefined}
          >
            <select
              id="team-code"
              className="select"
              value={form.code}
              onChange={(event) => update("code", event.target.value)}
              required
            >
              <option value="">Select code</option>
              {availableCodes.map((code) => (
                <option key={code.id} value={code.id}>
                  {code.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Province" htmlFor="team-province" required error={fieldMessage(fields, "province")}>
            <select
              id="team-province"
              className="select"
              value={form.province}
              onChange={(event) => update("province", event.target.value)}
              disabled={isProvincial || Boolean(team)}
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
          <Field label="Registration status" htmlFor="team-active">
            <label className="checkbox" style={{ paddingTop: 8 }}>
              <input
                id="team-active"
                type="checkbox"
                checked={form.active}
                onChange={(event) => update("active", event.target.checked)}
              />
              Team is active
            </label>
          </Field>

          <FormSection>Location</FormSection>
          <Field label="District" htmlFor="team-district" error={fieldMessage(fields, "district")}>
            <select
              id="team-district"
              className="select"
              value={form.district}
              onChange={(event) => update("district", event.target.value)}
              disabled={!form.province}
            >
              <option value="">Not specified</option>
              {districts.map((district) => (
                <option key={district.id} value={district.id}>
                  {district.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Municipality" htmlFor="team-municipality" error={fieldMessage(fields, "municipality")}>
            <select
              id="team-municipality"
              className="select"
              value={form.municipality}
              onChange={(event) => update("municipality", event.target.value)}
              disabled={!form.district}
            >
              <option value="">Not specified</option>
              {municipalities.map((municipality) => (
                <option key={municipality.id} value={municipality.id}>
                  {municipality.name}
                </option>
              ))}
            </select>
          </Field>

          <FormSection>Contact and registration fee</FormSection>
          <Field label="Contact person" htmlFor="team-contact" error={fieldMessage(fields, "contact_name")}>
            <input
              id="team-contact"
              className="input"
              value={form.contactName}
              onChange={(event) => update("contactName", event.target.value)}
            />
          </Field>
          <Field label="Contact phone" htmlFor="team-phone" error={fieldMessage(fields, "contact_phone")}>
            <input
              id="team-phone"
              className="input"
              value={form.contactPhone}
              onChange={(event) => update("contactPhone", event.target.value)}
              inputMode="tel"
            />
          </Field>
          <Field label="Contact email" htmlFor="team-email" error={fieldMessage(fields, "contact_email")}>
            <input
              id="team-email"
              className="input"
              type="email"
              value={form.contactEmail}
              onChange={(event) => update("contactEmail", event.target.value)}
            />
          </Field>
          <Field
            label="Team registration fee (rand)"
            htmlFor="team-fee"
            error={fieldMessage(fields, "fee_cents")}
            hint="Blank uses the fee configured for the code in this province."
          >
            <input
              id="team-fee"
              className="input"
              inputMode="decimal"
              value={form.fee}
              onChange={(event) => update("fee", event.target.value)}
              placeholder="Use configured fee"
            />
          </Field>
          <Field label="Notes" htmlFor="team-notes" className="span-2" error={fieldMessage(fields, "notes")}>
            <textarea
              id="team-notes"
              className="textarea"
              value={form.notes}
              onChange={(event) => update("notes", event.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

/* ---------------------------------------------------------------- players */

export function PlayerFormModal({
  player,
  presetTeam,
  onClose,
  onSaved,
}: {
  player?: Player;
  presetTeam?: number;
  onClose: () => void;
  onSaved: (player: Player) => void;
}) {
  const { notify } = useToast();
  const [teamList, setTeamList] = useState<Team[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});
  const [form, setForm] = useState({
    team: String(player?.team ?? presetTeam ?? ""),
    firstName: player?.firstName ?? "",
    lastName: player?.lastName ?? "",
    gender: player?.gender ?? "",
    dateOfBirth: player?.dateOfBirth ?? "",
    idNumber: player?.idNumber ?? "",
    phone: player?.phone ?? "",
    guardianName: player?.guardianName ?? "",
    guardianPhone: player?.guardianPhone ?? "",
    fee: randsFromCents(player?.feeCents),
    active: player?.active ?? true,
  });

  useEffect(() => {
    void teams
      .list({ pageSize: 200, sort: "name" })
      .then((page) => setTeamList(page.results))
      .catch(() => setTeamList([]));
  }, []);

  const selectedTeam = teamList.find((team) => team.id === Number(form.team));

  const update = (key: keyof typeof form, value: string | boolean) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const payload: Record<string, unknown> = {
      team: Number(form.team),
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      gender: form.gender,
      idNumber: form.idNumber.trim(),
      phone: form.phone.trim(),
      guardianName: form.guardianName.trim(),
      guardianPhone: form.guardianPhone.trim(),
      feeCents: centsFromRands(form.fee),
      active: form.active,
    };
    if (form.dateOfBirth) payload.dateOfBirth = form.dateOfBirth;
    try {
      const saved = player ? await players.update(player.id, payload) : await players.create(payload);
      notify(player ? "Player updated." : `Player “${saved.firstName} ${saved.lastName}” registered.`);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The player could not be saved.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={player ? "Edit player" : "Register a player"}
      description="Players are registered within a team, so the team must exist first."
      onClose={onClose}
      width="wide"
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="player-form" disabled={busy}>
            {busy ? "Saving…" : player ? "Save changes" : "Register player"}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error mb-16" role="alert">
          {error}
        </div>
      )}
      <form id="player-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="form-grid">
          <FormSection>Team</FormSection>
          <Field
            label="Team"
            htmlFor="player-team"
            required
            error={fieldMessage(fields, "team")}
            className="span-2"
            hint={selectedTeam ? `${selectedTeam.codeName} · ${selectedTeam.provinceName}` : undefined}
          >
            <select
              id="player-team"
              className="select"
              value={form.team}
              onChange={(event) => update("team", event.target.value)}
              disabled={Boolean(player)}
              required
            >
              <option value="">Select team</option>
              {teamList.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name} — {team.codeName} ({team.provinceName})
                </option>
              ))}
            </select>
          </Field>

          <FormSection>Player details</FormSection>
          <Field label="First name" htmlFor="player-first" required error={fieldMessage(fields, "first_name")}>
            <input
              id="player-first"
              className="input"
              value={form.firstName}
              onChange={(event) => update("firstName", event.target.value)}
              required
            />
          </Field>
          <Field label="Surname" htmlFor="player-last" required error={fieldMessage(fields, "last_name")}>
            <input
              id="player-last"
              className="input"
              value={form.lastName}
              onChange={(event) => update("lastName", event.target.value)}
              required
            />
          </Field>
          <Field label="Gender" htmlFor="player-gender" error={fieldMessage(fields, "gender")}>
            <select
              id="player-gender"
              className="select"
              value={form.gender}
              onChange={(event) => update("gender", event.target.value)}
            >
              {genders.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date of birth" htmlFor="player-dob" error={fieldMessage(fields, "date_of_birth")}>
            <input
              id="player-dob"
              className="input"
              type="date"
              value={form.dateOfBirth}
              onChange={(event) => update("dateOfBirth", event.target.value)}
            />
          </Field>
          <Field label="Identification number" htmlFor="player-id" error={fieldMessage(fields, "id_number")}>
            <input
              id="player-id"
              className="input"
              value={form.idNumber}
              onChange={(event) => update("idNumber", event.target.value)}
            />
          </Field>
          <Field label="Phone" htmlFor="player-phone" error={fieldMessage(fields, "phone")}>
            <input
              id="player-phone"
              className="input"
              value={form.phone}
              onChange={(event) => update("phone", event.target.value)}
              inputMode="tel"
            />
          </Field>
          <Field label="Guardian name" htmlFor="player-guardian" error={fieldMessage(fields, "guardian_name")}>
            <input
              id="player-guardian"
              className="input"
              value={form.guardianName}
              onChange={(event) => update("guardianName", event.target.value)}
            />
          </Field>
          <Field label="Guardian phone" htmlFor="player-guardian-phone" error={fieldMessage(fields, "guardian_phone")}>
            <input
              id="player-guardian-phone"
              className="input"
              value={form.guardianPhone}
              onChange={(event) => update("guardianPhone", event.target.value)}
              inputMode="tel"
            />
          </Field>
          <Field
            label="Player registration fee (rand)"
            htmlFor="player-fee"
            error={fieldMessage(fields, "fee_cents")}
            hint="Blank uses the fee configured for the team’s code in its province."
          >
            <input
              id="player-fee"
              className="input"
              inputMode="decimal"
              value={form.fee}
              onChange={(event) => update("fee", event.target.value)}
              placeholder="Use configured fee"
            />
          </Field>
          <Field label="Status" htmlFor="player-active">
            <label className="checkbox" style={{ paddingTop: 8 }}>
              <input
                id="player-active"
                type="checkbox"
                checked={form.active}
                onChange={(event) => update("active", event.target.checked)}
              />
              Player is active
            </label>
          </Field>
        </div>
      </form>
    </Modal>
  );
}
