import { Link } from "react-router-dom";
import { geography } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { ErrorState, SkeletonRows } from "../components/State";
import { useAsync } from "../hooks";

export function ProvincesPage() {
  const { admin } = useAuth();
  const provinces = useAsync(() => geography.provinces(), []);
  const isSuper = admin?.role === "super";

  return (
    <div className="section-stack">
      <PageHeader
        title="Provinces"
        subtitle={
          isSuper
            ? "The nine provincial structures. Each Provincial Administrator is limited to their own province."
            : `Your province is ${admin?.provinceName}. Records outside this province are not accessible to you.`
        }
      />

      {provinces.loading && (
        <div className="card">
          <SkeletonRows rows={4} columns={3} />
        </div>
      )}
      {provinces.error && <ErrorState message={provinces.error} onRetry={provinces.reload} />}

      {provinces.data && (
        <div className="tile-grid">
          {provinces.data.map((province) => (
            <article className="card" key={province.id} style={{ display: "flex", flexDirection: "column" }}>
              <div className="card-header">
                <div className="flex items-center gap-12">
                  <span className="tile-icon" style={{ width: 42 }}>
                    <Icon name="map" size={20} />
                  </span>
                  <div>
                    <h2 style={{ fontSize: "1.05rem" }}>{province.name}</h2>
                    <p>
                      {province.administratorCount} administrator{province.administratorCount === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>
              </div>
              <div className="card-body" style={{ flex: 1 }}>
                <div className="grid grid-3" style={{ gap: 10 }}>
                  <div className="detail-item">
                    <dt>Members</dt>
                    <dd className="strong" style={{ fontSize: "1.35rem" }}>
                      {province.memberCount}
                    </dd>
                  </div>
                  <div className="detail-item">
                    <dt>Teams</dt>
                    <dd className="strong" style={{ fontSize: "1.35rem" }}>
                      {province.teamCount}
                    </dd>
                  </div>
                  <div className="detail-item">
                    <dt>Codes</dt>
                    <dd className="strong" style={{ fontSize: "1.35rem" }}>
                      {province.codeCount}
                    </dd>
                  </div>
                </div>
              </div>
              <div className="card-footer" style={{ justifyContent: "flex-start" }}>
                <Link className="btn btn-secondary btn-small" to={`/members?provinceId=${province.id}`}>
                  <Icon name="members" size={15} /> Members
                </Link>
                <Link className="btn btn-secondary btn-small" to={`/teams?provinceId=${province.id}`}>
                  <Icon name="shield" size={15} /> Teams
                </Link>
                <Link className="btn btn-secondary btn-small" to="/codes">
                  <Icon name="medal" size={15} /> Codes
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="notice-strip">
        <Icon name="info" size={17} />
        <span>
          Provincial records are separated in the database. Administrators are not able to open or edit another
          province’s members, teams, players, events or payments.
        </span>
      </div>
    </div>
  );
}
