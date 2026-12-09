import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, geography, members } from "../api";
import { useAuth } from "../auth";
import { Field, FormSection } from "./Field";
import { Modal } from "./Modal";
import { useToast } from "../toast";
import type { District, Member, Municipality, Province } from "../types";

function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const idTypes = [
  { value: "sa_id", label: "South African ID" },
  { value: "passport", label: "Passport" },
  { value: "other", label: "Other identification" },
];

const genders = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
  { value: "undisclosed", label: "Prefer not to say" },
];

interface MemberState {
  first_name: string;
  last_name: string;
  id_type: string;
  id_number: string;
  date_of_birth: string;
  gender: string;
  nationality: string;
  phone: string;
  email: string;
  address_line1: string;
  address_line2: string;
  suburb: string;
  city: string;
  province: string;
  district: string;
  municipality: string;
  start_date: string;
  notes: string;
}

export function MemberFormModal({
  member,
  onClose,
  onSaved,
}: {
  member?: Member;
  onClose: () => void;
  onSaved: (member: Member) => void;
}) {
  const { admin, settings } = useAuth();
  const { notify } = useToast();
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});

  const [form, setForm] = useState<MemberState>(() => ({
    first_name: member?.firstName ?? "",
    last_name: member?.lastName ?? "",
    id_type: member?.idType ?? "sa_id",
    id_number: member?.idNumber ?? "",
    date_of_birth: member?.dateOfBirth ?? "",
    gender: member?.gender ?? "",
    nationality: member?.nationality ?? "South African",
    phone: member?.phone ?? "",
    email: member?.email ?? "",
    address_line1: member?.addressLine1 ?? "",
    address_line2: member?.addressLine2 ?? "",
    suburb: member?.suburb ?? "",
    city: member?.city ?? "",
    province: String(member?.province ?? admin?.province ?? ""),
    district: member?.district ? String(member.district) : "",
    municipality: member?.municipality ? String(member.municipality) : "",
    start_date: member?.startDate ?? today(),
    notes: member?.notes ?? "",
  }));

  useEffect(() => {
    void geography
      .provinces()
      .then(setProvinces)
      .catch(() => setProvinces([]));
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

  const update = (key: keyof MemberState, value: string) => {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === "province") {
        next.district = "";
        next.municipality = "";
      }
      if (key === "district") {
        next.municipality = "";
      }
      return next;
    });
  };

  const fieldError = (key: string) => {
    const value = fields[key];
    if (!value) return undefined;
    return Array.isArray(value) ? value[0] : value;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const payload: Record<string, unknown> = {
      firstName: form.first_name.trim(),
      lastName: form.last_name.trim(),
      idType: form.id_type,
      idNumber: form.id_number.trim(),
      gender: form.gender,
      nationality: form.nationality.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      addressLine1: form.address_line1.trim(),
      addressLine2: form.address_line2.trim(),
      suburb: form.suburb.trim(),
      city: form.city.trim(),
      province: Number(form.province),
      district: form.district ? Number(form.district) : null,
      municipality: form.municipality ? Number(form.municipality) : null,
      startDate: form.start_date,
      notes: form.notes.trim(),
    };
    if (form.date_of_birth) payload.dateOfBirth = form.date_of_birth;
    try {
      const saved = member ? await members.update(member.id, payload) : await members.create(payload);
      notify(member ? "Member details updated." : `Member registered${saved.membershipNumber ? ` as ${saved.membershipNumber}` : ""}.`);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The member could not be saved.");
      }
    } finally {
      setBusy(false);
    }
  };

  const isProvincial = admin?.role === "provincial";

  return (
    <Modal
      title={member ? "Edit member" : "Register a member"}
      description={
        member
          ? `Membership number ${member.membershipNumber}. Changes are written to the audit trail.`
          : `A 12-month membership is ${(settings.membershipFeeCents / 100).toFixed(2)} rand, once off. Payment can be recorded after registration.`
      }
      onClose={onClose}
      width="wide"
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy} type="button">
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="member-form" disabled={busy}>
            {busy ? "Saving…" : member ? "Save changes" : "Register member"}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error mb-16" role="alert">
          {error}
        </div>
      )}
      <form id="member-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="form-grid">
          <FormSection>Personal details</FormSection>
          <Field label="First name" htmlFor="member-first" required error={fieldError("first_name")}>
            <input
              id="member-first"
              className="input"
              value={form.first_name}
              onChange={(event) => update("first_name", event.target.value)}
              required
            />
          </Field>
          <Field label="Surname" htmlFor="member-last" required error={fieldError("last_name")}>
            <input
              id="member-last"
              className="input"
              value={form.last_name}
              onChange={(event) => update("last_name", event.target.value)}
              required
            />
          </Field>
          <Field label="Identification type" htmlFor="member-id-type" required error={fieldError("id_type")}>
            <select
              id="member-id-type"
              className="select"
              value={form.id_type}
              onChange={(event) => update("id_type", event.target.value)}
            >
              {idTypes.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Identification number"
            htmlFor="member-id-number"
            error={fieldError("id_number")}
            hint={form.id_type === "sa_id" ? "A valid 13-digit South African ID number is checked." : undefined}
          >
            <input
              id="member-id-number"
              className="input"
              value={form.id_number}
              onChange={(event) => update("id_number", event.target.value)}
              autoComplete="off"
            />
          </Field>
          <Field label="Date of birth" htmlFor="member-dob" error={fieldError("date_of_birth")}>
            <input
              id="member-dob"
              className="input"
              type="date"
              value={form.date_of_birth}
              onChange={(event) => update("date_of_birth", event.target.value)}
            />
          </Field>
          <Field label="Gender" htmlFor="member-gender" error={fieldError("gender")}>
            <select
              id="member-gender"
              className="select"
              value={form.gender}
              onChange={(event) => update("gender", event.target.value)}
            >
              <option value="">Not specified</option>
              {genders.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Nationality"
            htmlFor="member-nationality"
            error={fieldError("nationality")}
            hint="Foreign nationals can register using a passport or other identification."
          >
            <input
              id="member-nationality"
              className="input"
              value={form.nationality}
              onChange={(event) => update("nationality", event.target.value)}
            />
          </Field>

          <FormSection>Contact details</FormSection>
          <Field label="Mobile phone" htmlFor="member-phone" error={fieldError("phone")}>
            <input
              id="member-phone"
              className="input"
              value={form.phone}
              onChange={(event) => update("phone", event.target.value)}
              autoComplete="tel"
              inputMode="tel"
            />
          </Field>
          <Field label="Email address" htmlFor="member-email" error={fieldError("email")}>
            <input
              id="member-email"
              className="input"
              type="email"
              value={form.email}
              onChange={(event) => update("email", event.target.value)}
              autoComplete="email"
            />
          </Field>
          <Field label="Street address" htmlFor="member-address1" className="span-2" error={fieldError("address_line1")}>
            <input
              id="member-address1"
              className="input"
              value={form.address_line1}
              onChange={(event) => update("address_line1", event.target.value)}
              autoComplete="address-line1"
            />
          </Field>
          <Field label="Address line 2" htmlFor="member-address2" error={fieldError("address_line2")}>
            <input
              id="member-address2"
              className="input"
              value={form.address_line2}
              onChange={(event) => update("address_line2", event.target.value)}
              autoComplete="address-line2"
            />
          </Field>
          <Field label="Suburb" htmlFor="member-suburb" error={fieldError("suburb")}>
            <input
              id="member-suburb"
              className="input"
              value={form.suburb}
              onChange={(event) => update("suburb", event.target.value)}
            />
          </Field>
          <Field label="City or town" htmlFor="member-city" error={fieldError("city")}>
            <input
              id="member-city"
              className="input"
              value={form.city}
              onChange={(event) => update("city", event.target.value)}
              autoComplete="address-level2"
            />
          </Field>

          <FormSection>Provincial structure and membership</FormSection>
          <Field label="Province" htmlFor="member-province" required error={fieldError("province")}>
            <select
              id="member-province"
              className="select"
              value={form.province}
              onChange={(event) => update("province", event.target.value)}
              disabled={isProvincial}
            >
              <option value="">Select province</option>
              {provinces.map((province) => (
                <option key={province.id} value={province.id}>
                  {province.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Membership start date" htmlFor="member-start" required error={fieldError("start_date")}>
            <input
              id="member-start"
              className="input"
              type="date"
              value={form.start_date}
              onChange={(event) => update("start_date", event.target.value)}
              required
            />
          </Field>
          <Field label="District" htmlFor="member-district" error={fieldError("district")}>
            <select
              id="member-district"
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
          <Field label="Municipality" htmlFor="member-municipality" error={fieldError("municipality")}>
            <select
              id="member-municipality"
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
          <Field label="Notes" htmlFor="member-notes" className="span-2" error={fieldError("notes")}>
            <textarea
              id="member-notes"
              className="textarea"
              value={form.notes}
              onChange={(event) => update("notes", event.target.value)}
              placeholder="Optional administrative note"
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
