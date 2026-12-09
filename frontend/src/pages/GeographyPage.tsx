import { useState } from "react";
import { geography } from "../api";
import { useAuth } from "../auth";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DistrictFormModal, MunicipalityFormModal } from "../components/GeographyForms";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { ErrorState, SkeletonRows } from "../components/State";
import { useAsync, useDebounced } from "../hooks";
import { useToast } from "../toast";
import type { District, Municipality } from "../types";

type Tab = "districts" | "municipalities";

export function GeographyPage() {
  const { admin } = useAuth();
  const { notify } = useToast();
  const [tab, setTab] = useState<Tab>("districts");
  const [query, setQuery] = useState("");
  const [provinceId, setProvinceId] = useState("");
  const [page, setPage] = useState(0);
  const [showDistrict, setShowDistrict] = useState(false);
  const [editingDistrict, setEditingDistrict] = useState<District | undefined>();
  const [showMunicipality, setShowMunicipality] = useState(false);
  const [editingMunicipality, setEditingMunicipality] = useState<Municipality | undefined>();
  const [deleteTarget, setDeleteTarget] = useState<{ kind: Tab; id: number; name: string } | null>(null);
  const debounced = useDebounced(query);
  const isSuper = admin?.role === "super";

  const provinces = useAsync(() => geography.provinces(), []);
  const districts = useAsync(
    () => geography.districts({ provinceId: provinceId || undefined, q: debounced }),
    [provinceId, debounced, page],
  );
  const municipalities = useAsync(
    () => geography.municipalities({ provinceId: provinceId || undefined, q: debounced }),
    [provinceId, debounced, page],
  );
  const active = tab === "districts" ? districts : municipalities;

  const remove = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === "districts") await geography.removeDistrict(deleteTarget.id);
    else await geography.removeMunicipality(deleteTarget.id);
    notify(`${deleteTarget.kind === "districts" ? "District" : "Municipality"} deleted.`);
    setDeleteTarget(null);
    districts.reload();
    municipalities.reload();
  };

  return (
    <div className="section-stack">
      <PageHeader
        title="Districts and municipalities"
        subtitle="Maintain the district and municipal structure used for member, team and event addresses."
        actions={
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              if (tab === "districts") {
                setEditingDistrict(undefined);
                setShowDistrict(true);
              } else {
                setEditingMunicipality(undefined);
                setShowMunicipality(true);
              }
            }}
          >
            <Icon name="plus" size={17} /> Add {tab === "districts" ? "district" : "municipality"}
          </button>
        }
      />

      <div className="tabs" role="tablist" aria-label="Geography types">
        <button
          className={`tab${tab === "districts" ? " active" : ""}`}
          onClick={() => setTab("districts")}
          type="button"
          role="tab"
          aria-selected={tab === "districts"}
        >
          Districts ({districts.data?.length ?? 0})
        </button>
        <button
          className={`tab${tab === "municipalities" ? " active" : ""}`}
          onClick={() => setTab("municipalities")}
          type="button"
          role="tab"
          aria-selected={tab === "municipalities"}
        >
          Municipalities ({municipalities.data?.length ?? 0})
        </button>
      </div>

      <div className="card">
        <div className="card-body">
          <div className="toolbar">
            <div className="search-box">
              <Icon className="icon" name="search" size={17} />
              <input
                className="input"
                placeholder={`Search ${tab}`}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(0);
                }}
                aria-label="Search geography"
              />
            </div>
            {isSuper && (
              <select
                className="select"
                value={provinceId}
                onChange={(event) => {
                  setProvinceId(event.target.value);
                  setPage(0);
                }}
                aria-label="Filter by province"
              >
                <option value="">All provinces</option>
                {(provinces.data ?? []).map((province) => (
                  <option key={province.id} value={province.id}>
                    {province.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {active.loading && <SkeletonRows rows={6} columns={4} />}
          {active.error && <ErrorState message={active.error} onRetry={active.reload} />}

          {!active.loading && !active.error && tab === "districts" && districts.data && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>District</th>
                    <th>Province</th>
                    <th className="numeric">Municipalities</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {districts.data.length === 0 && (
                    <tr>
                      <td colSpan={4}>
                        <div className="table-empty">No districts have been captured yet.</div>
                      </td>
                    </tr>
                  )}
                  {districts.data.map((district) => (
                    <tr key={district.id}>
                      <td className="cell-title">{district.name}</td>
                      <td>{district.provinceName}</td>
                      <td className="numeric">{district.municipalityCount}</td>
                      <td className="numeric">
                        <div className="field-row" style={{ justifyContent: "flex-end" }}>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={() => {
                              setEditingDistrict(district);
                              setShowDistrict(true);
                            }}
                          >
                            <Icon name="edit" size={15} /> Edit
                          </button>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={() => setDeleteTarget({ kind: "districts", id: district.id, name: district.name })}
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

          {!active.loading && !active.error && tab === "municipalities" && municipalities.data && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Municipality</th>
                    <th>District</th>
                    <th>Province</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {municipalities.data.length === 0 && (
                    <tr>
                      <td colSpan={4}>
                        <div className="table-empty">No municipalities have been captured yet.</div>
                      </td>
                    </tr>
                  )}
                  {municipalities.data.map((municipality) => (
                    <tr key={municipality.id}>
                      <td className="cell-title">{municipality.name}</td>
                      <td>{municipality.districtName}</td>
                      <td>{municipality.provinceName}</td>
                      <td className="numeric">
                        <div className="field-row" style={{ justifyContent: "flex-end" }}>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={() => {
                              setEditingMunicipality(municipality);
                              setShowMunicipality(true);
                            }}
                          >
                            <Icon name="edit" size={15} /> Edit
                          </button>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ kind: "municipalities", id: municipality.id, name: municipality.name })
                            }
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
      </div>

      <div className="notice-strip">
        <Icon name="info" size={17} />
        <span>
          Districts and municipalities are reference data. Deleting a district that is already used by a record is
          blocked so that member addresses are not silently lost.
        </span>
      </div>

      {showDistrict && (
        <DistrictFormModal
          district={editingDistrict}
          onClose={() => setShowDistrict(false)}
          onSaved={() => districts.reload()}
        />
      )}
      {showMunicipality && (
        <MunicipalityFormModal
          municipality={editingMunicipality}
          onClose={() => setShowMunicipality(false)}
          onSaved={() => municipalities.reload()}
        />
      )}
      {deleteTarget && (
        <ConfirmDialog
          title={`Delete ${deleteTarget.kind === "districts" ? "district" : "municipality"}`}
          message={`Delete “${deleteTarget.name}”? This can only succeed when no records are using it.`}
          confirmLabel="Delete"
          danger
          onConfirm={remove}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
