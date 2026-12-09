import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, geography } from "../api";
import { useAuth } from "../auth";
import { useToast } from "../toast";
import type { District, Municipality, Province } from "../types";
import { Field } from "./Field";
import { Modal } from "./Modal";

function fieldMessage(fields: Record<string, string | string[]>, key: string) {
  const camel = key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  const value = fields[key] ?? fields[camel];
  if (!value) return undefined;
  return Array.isArray(value) ? value[0] : value;
}

export function DistrictFormModal({
  district,
  onClose,
  onSaved,
}: {
  district?: District;
  onClose: () => void;
  onSaved: (district: District) => void;
}) {
  const { admin } = useAuth();
  const { notify } = useToast();
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});
  const [form, setForm] = useState({
    name: district?.name ?? "",
    province: String(district?.province ?? admin?.province ?? ""),
  });

  useEffect(() => {
    void geography.provinces().then(setProvinces).catch(() => setProvinces([]));
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    try {
      const saved = district
        ? await geography.updateDistrict(district.id, { name: form.name.trim() })
        : await geography.createDistrict({ name: form.name.trim(), province: Number(form.province) });
      notify(district ? "District updated." : `District “${saved.name}” added.`);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The district could not be saved.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={district ? "Edit district" : "Add a district"}
      onClose={onClose}
      width="narrow"
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="district-form" disabled={busy}>
            {busy ? "Saving…" : district ? "Save changes" : "Add district"}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error mb-16" role="alert">
          {error}
        </div>
      )}
      <form id="district-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="form-grid">
          <Field label="District name" htmlFor="district-name" required error={fieldMessage(fields, "name")} className="span-2">
            <input
              id="district-name"
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
          </Field>
          <Field label="Province" htmlFor="district-province" required error={fieldMessage(fields, "province")} className="span-2">
            <select
              id="district-province"
              className="select"
              value={form.province}
              onChange={(event) => setForm({ ...form, province: event.target.value })}
              disabled={admin?.role === "provincial" || Boolean(district)}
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
        </div>
      </form>
    </Modal>
  );
}

export function MunicipalityFormModal({
  municipality,
  presetDistrict,
  onClose,
  onSaved,
}: {
  municipality?: Municipality;
  presetDistrict?: number;
  onClose: () => void;
  onSaved: (municipality: Municipality) => void;
}) {
  const { admin } = useAuth();
  const { notify } = useToast();
  const [districts, setDistricts] = useState<District[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string | string[]>>({});
  const [form, setForm] = useState({
    name: municipality?.name ?? "",
    district: String(municipality?.district ?? presetDistrict ?? ""),
  });

  useEffect(() => {
    void geography
      .districts(admin?.role === "provincial" && admin.province ? { provinceId: admin.province } : undefined)
      .then(setDistricts)
      .catch(() => setDistricts([]));
  }, [admin]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    try {
      const saved = municipality
        ? await geography.updateMunicipality(municipality.id, { name: form.name.trim() })
        : await geography.createMunicipality({ name: form.name.trim(), district: Number(form.district) });
      notify(municipality ? "Municipality updated." : `Municipality “${saved.name}” added.`);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError(err instanceof Error ? err.message : "The municipality could not be saved.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={municipality ? "Edit municipality" : "Add a municipality"}
      onClose={onClose}
      width="narrow"
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="municipality-form" disabled={busy}>
            {busy ? "Saving…" : municipality ? "Save changes" : "Add municipality"}
          </button>
        </>
      }
    >
      {error && (
        <div className="alert alert-error mb-16" role="alert">
          {error}
        </div>
      )}
      <form id="municipality-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="form-grid">
          <Field label="Municipality name" htmlFor="municipality-name" required error={fieldMessage(fields, "name")} className="span-2">
            <input
              id="municipality-name"
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
          </Field>
          <Field label="District" htmlFor="municipality-district" required error={fieldMessage(fields, "district")} className="span-2">
            <select
              id="municipality-district"
              className="select"
              value={form.district}
              onChange={(event) => setForm({ ...form, district: event.target.value })}
              disabled={Boolean(municipality)}
              required
            >
              <option value="">Select district</option>
              {districts.map((district) => (
                <option key={district.id} value={district.id}>
                  {district.name} ({district.provinceName})
                </option>
              ))}
            </select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}
