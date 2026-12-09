import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  ApiError,
  centsFromRands,
  codes,
  geography,
  members,
  payments,
  players,
  randsFromCents,
  teams,
} from "../api";
import { useAuth } from "../auth";
import { useToast } from "../toast";
import type {
  CodeRegistration,
  Member,
  Payment,
  Player,
  Province,
  Team,
} from "../types";
import { Field, FormSection } from "./Field";
import { Modal } from "./Modal";

function fieldMessage(fields: Record<string, string | string[]>, key: string) {
  const camel = key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  const value = fields[key] ?? fields[camel];
  if (!value) return undefined;
  return Array.isArray(value) ? value[0] : value;
}

function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export const paymentCategories = [
  { value: "membership", label: "Membership" },
  { value: "team_registration", label: "Team registration" },
  { value: "player_registration", label: "Player registration" },
  { value: "code_affiliation", label: "Sporting code affiliation" },
  { value: "other", label: "Other" },
];

export const paymentMethods = [
  { value: "cash", label: "Cash" },
  { value: "eft", label: "EFT / bank transfer" },
  { value: "card", label: "Card" },
  { value: "mobile", label: "Mobile money" },
  { value: "other", label: "Other" },
];

export interface PaymentPreset {
  category: string;
  member?: number;
  team?: number;
  player?: number;
  codeRegistration?: number;
  amountCents?: number | null;
}

export function PaymentFormModal({
  preset,
  onClose,
  onSaved,
}: {
  preset?: PaymentPreset;
  onClose: () => void;
  onSaved: (payment: Payment) => void;
}) {
  const { admin, settings } = useAuth();
  const { notify } = useToast();
  const [memberList, setMemberList] = useState<Member[]>([]);
  const [teamList, setTeamList] = useState<Team[]>([]);
  const [playerList, setPlayerList] = useState<Player[]>([]);
  const [registrationList, setRegistrationList] = useState<CodeRegistration[]>([]);
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});

  const initialCategory = preset?.category ?? "membership";
  const [form, setForm] = useState({
    category: initialCategory,
    member: preset?.member ? String(preset.member) : "",
    team: preset?.team ? String(preset.team) : "",
    player: preset?.player ? String(preset.player) : "",
    codeRegistration: preset?.codeRegistration ? String(preset.codeRegistration) : "",
    province: String(admin?.province ?? ""),
    amount: randsFromCents(preset?.amountCents ?? (initialCategory === "membership" ? settings.membershipFeeCents : null)),
    method: "cash",
    reference: "",
    paidAt: today(),
    note: "",
  });

  useEffect(() => {
    void members
      .list({ pageSize: 200, sort: "name" })
      .then((page) => setMemberList(page.results))
      .catch(() => setMemberList([]));
    void teams
      .list({ pageSize: 200, sort: "name" })
      .then((page) => setTeamList(page.results))
      .catch(() => setTeamList([]));
    void players
      .list({ pageSize: 200 })
      .then((page) => setPlayerList(page.results))
      .catch(() => setPlayerList([]));
    void codes.registrations().then(setRegistrationList).catch(() => setRegistrationList([]));
    void geography.provinces().then(setProvinces).catch(() => setProvinces([]));
  }, []);

  const isSuper = admin?.role === "super";

  const effectiveProvince = useMemo(() => {
    if (form.category === "membership") {
      return memberList.find((member) => member.id === Number(form.member))?.province ?? null;
    }
    if (form.category === "team_registration") {
      return teamList.find((team) => team.id === Number(form.team))?.province ?? null;
    }
    if (form.category === "player_registration") {
      return playerList.find((player) => player.id === Number(form.player))?.province ?? null;
    }
    if (form.category === "code_affiliation") {
      return registrationList.find((row) => row.id === Number(form.codeRegistration))?.province ?? null;
    }
    return form.province ? Number(form.province) : null;
  }, [form, memberList, teamList, playerList, registrationList]);

  const update = (key: keyof typeof form, value: string) => {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === "category") {
        next.member = "";
        next.team = "";
        next.player = "";
        next.codeRegistration = "";
        if (value === "membership") next.amount = randsFromCents(settings.membershipFeeCents);
        else next.amount = "";
      }
      if (key === "member") {
        const member = memberList.find((row) => row.id === Number(value));
        if (member) next.amount = randsFromCents(settings.membershipFeeCents - member.paidCents);
      }
      if (key === "team") {
        const team = teamList.find((row) => row.id === Number(value));
        if (team?.feeCents !== null && team?.feeCents !== undefined) {
          next.amount = randsFromCents(Math.max(0, team.feeCents - team.paidCents));
        }
      }
      if (key === "player") {
        const player = playerList.find((row) => row.id === Number(value));
        if (player?.feeCents !== null && player?.feeCents !== undefined) {
          next.amount = randsFromCents(Math.max(0, player.feeCents - player.paidCents));
        }
      }
      if (key === "codeRegistration") {
        const registration = registrationList.find((row) => row.id === Number(value));
        if (registration?.resolvedAffiliationFeeCents != null) {
          next.amount = randsFromCents(registration.resolvedAffiliationFeeCents);
        }
      }
      return next;
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const payload: Record<string, unknown> = {
      category: form.category,
      amountCents: centsFromRands(form.amount),
      method: form.method,
      reference: form.reference.trim(),
      paidAt: form.paidAt,
      note: form.note.trim(),
    };
    if (form.category === "membership") payload.member = Number(form.member);
    if (form.category === "team_registration") payload.team = Number(form.team);
    if (form.category === "player_registration") payload.player = Number(form.player);
    if (form.category === "code_affiliation") payload.codeRegistration = Number(form.codeRegistration);
    if (form.category === "other" && effectiveProvince) payload.province = effectiveProvince;
    try {
      const saved = await payments.create(payload);
      notify(`Payment recorded. Receipt ${saved.receiptNumber}.`);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The payment could not be recorded.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Record a payment"
      description="A receipt number is generated automatically. Payments are never edited — void a payment instead."
      onClose={onClose}
      width="wide"
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="payment-form" disabled={busy}>
            {busy ? "Recording…" : "Record payment"}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error mb-16" role="alert">
          {error}
        </div>
      )}
      <form id="payment-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="form-grid">
          <FormSection>What is being paid for</FormSection>
          <Field label="Payment category" htmlFor="payment-category" required error={fieldMessage(fields, "category")}>
            <select
              id="payment-category"
              className="select"
              value={form.category}
              onChange={(event) => update("category", event.target.value)}
            >
              {paymentCategories.map((category) => (
                <option key={category.value} value={category.value}>
                  {category.label}
                </option>
              ))}
            </select>
          </Field>

          {form.category === "membership" && (
            <Field label="Member" htmlFor="payment-member" required error={fieldMessage(fields, "member")}>
              <select
                id="payment-member"
                className="select"
                value={form.member}
                onChange={(event) => update("member", event.target.value)}
                required
              >
                <option value="">Select member</option>
                {memberList.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.fullName} ({member.membershipNumber})
                  </option>
                ))}
              </select>
            </Field>
          )}

          {form.category === "team_registration" && (
            <Field label="Team" htmlFor="payment-team" required error={fieldMessage(fields, "team")}>
              <select
                id="payment-team"
                className="select"
                value={form.team}
                onChange={(event) => update("team", event.target.value)}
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
          )}

          {form.category === "player_registration" && (
            <Field label="Player" htmlFor="payment-player" required error={fieldMessage(fields, "player")}>
              <select
                id="payment-player"
                className="select"
                value={form.player}
                onChange={(event) => update("player", event.target.value)}
                required
              >
                <option value="">Select player</option>
                {playerList.map((player) => (
                  <option key={player.id} value={player.id}>
                    {player.firstName} {player.lastName} — {player.teamName}
                  </option>
                ))}
              </select>
            </Field>
          )}

          {form.category === "code_affiliation" && (
            <Field label="Code registration" htmlFor="payment-registration" required error={fieldMessage(fields, "code_registration")}>
              <select
                id="payment-registration"
                className="select"
                value={form.codeRegistration}
                onChange={(event) => update("codeRegistration", event.target.value)}
                required
              >
                <option value="">Select code registration</option>
                {registrationList.map((registration) => (
                  <option key={registration.id} value={registration.id}>
                    {registration.codeName} — {registration.provinceName}
                  </option>
                ))}
              </select>
            </Field>
          )}

          {form.category === "other" && isSuper && (
            <Field label="Province" htmlFor="payment-province" error={fieldMessage(fields, "province")}>
              <select
                id="payment-province"
                className="select"
                value={form.province}
                onChange={(event) => update("province", event.target.value)}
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

          <FormSection>Payment details</FormSection>
          <Field label="Amount (rand)" htmlFor="payment-amount" required error={fieldMessage(fields, "amount_cents")}>
            <input
              id="payment-amount"
              className="input"
              inputMode="decimal"
              value={form.amount}
              onChange={(event) => update("amount", event.target.value)}
              required
            />
          </Field>
          <Field label="Payment method" htmlFor="payment-method" required error={fieldMessage(fields, "method")}>
            <select
              id="payment-method"
              className="select"
              value={form.method}
              onChange={(event) => update("method", event.target.value)}
            >
              {paymentMethods.map((method) => (
                <option key={method.value} value={method.value}>
                  {method.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Payment date" htmlFor="payment-date" required error={fieldMessage(fields, "paid_at")}>
            <input
              id="payment-date"
              className="input"
              type="date"
              value={form.paidAt}
              onChange={(event) => update("paidAt", event.target.value)}
              required
            />
          </Field>
          <Field label="Reference" htmlFor="payment-reference" error={fieldMessage(fields, "reference")} hint="Bank reference or receipt slip number.">
            <input
              id="payment-reference"
              className="input"
              value={form.reference}
              onChange={(event) => update("reference", event.target.value)}
            />
          </Field>
          <Field label="Note" htmlFor="payment-note" className="span-2" error={fieldMessage(fields, "note")}>
            <input
              id="payment-note"
              className="input"
              value={form.note}
              onChange={(event) => update("note", event.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
