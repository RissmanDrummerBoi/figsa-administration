import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { download, formatDate, geography, members, money } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/Icon";
import { MemberFormModal } from "../components/MemberForm";
import { PageHeader } from "../components/PageHeader";
import { EmptyState, ErrorState, Pagination, SkeletonRows } from "../components/State";
import { StatusPill } from "../components/Status";
import { useAsync, useDebounced } from "../hooks";
import type { Member } from "../types";

const statusOptions = [
  { value: "", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "expired", label: "Expired" },
  { value: "inactive", label: "Deactivated" },
];

export function MembersPage() {
  const { admin } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [provinceId, setProvinceId] = useState(params.get("provinceId") ?? "");
  const [sort, setSort] = useState("-created");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Member | undefined>();
  const debounced = useDebounced(query);

  const result = useAsync(
    () =>
      members.list({
        q: debounced,
        status,
        provinceId: provinceId || undefined,
        sort,
        page,
        pageSize: 25,
      }),
    [debounced, status, provinceId, sort, page],
  );

  const provinces = useAsync(() => geography.provinces(), []);
  const isSuper = admin?.role === "super";

  const openCreate = () => {
    setEditing(undefined);
    setShowForm(true);
  };

  const exportCsv = async () => {
    await download(`/exports/members.csv${status ? `?status=${status}` : ""}`, "figsa-members.csv");
  };

  return (
    <div className="section-stack">
      <PageHeader
        title="Membership"
        subtitle="Register members, renew their 12-month membership, manage status and issue digital membership cards."
        actions={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => void exportCsv()}>
              <Icon name="download" size={16} /> Export CSV
            </button>
            <button className="btn btn-primary" type="button" onClick={openCreate}>
              <Icon name="plus" size={17} /> Register member
            </button>
          </>
        }
      />

      <div className="card">
        <div className="card-body">
          <div className="toolbar">
            <div className="search-box">
              <Icon className="icon" name="search" size={17} />
              <input
                className="input"
                placeholder="Search name, membership number, ID or contact"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                aria-label="Search members"
              />
            </div>
            <select
              className="select"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by status"
            >
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {isSuper && (
              <select
                className="select"
                value={provinceId}
                onChange={(event) => {
                  setProvinceId(event.target.value);
                  setPage(1);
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
            <select className="select" value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort members">
              <option value="-created">Newest first</option>
              <option value="name">Name A–Z</option>
              <option value="-name">Name Z–A</option>
              <option value="number">Membership number</option>
              <option value="expiry">Expiry date</option>
              <option value="-expiry">Latest expiry</option>
            </select>
          </div>

          {result.loading && <SkeletonRows rows={6} columns={5} />}
          {result.error && <ErrorState message={result.error} onRetry={result.reload} />}
          {result.data && result.data.results.length === 0 && (
            <EmptyState
              icon="members"
              title="No members match these filters"
              description="Try a different search or register the first member for this area."
              action={
                <button className="btn btn-primary" type="button" onClick={openCreate}>
                  <Icon name="plus" size={16} /> Register member
                </button>
              }
            />
          )}
          {result.data && result.data.results.length > 0 && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Contact</th>
                    <th>Province</th>
                    <th>Status</th>
                    <th>Membership fee</th>
                    <th>Valid until</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.results.map((member) => (
                    <tr
                      className="clickable"
                      key={member.id}
                      onClick={() => navigate(`/members/${member.id}`)}
                    >
                      <td>
                        <div className="cell-title">{member.fullName}</div>
                        <div className="cell-sub mono">{member.membershipNumber}</div>
                      </td>
                      <td>
                        <div>{member.phone || "—"}</div>
                        <div className="cell-sub">{member.email || member.idNumber || "No contact recorded"}</div>
                      </td>
                      <td>
                        <div>{member.provinceName}</div>
                        <div className="cell-sub">{member.districtName || "No district"}</div>
                      </td>
                      <td>
                        <StatusPill value={member.status} />
                      </td>
                      <td>
                        <div className="amount">{money(member.paidCents)}</div>
                        <div className="cell-sub">
                          {member.feeState === "paid" ? "Paid in full" : `of ${money(member.feeCents)}`}
                        </div>
                      </td>
                      <td>{formatDate(member.expiryDate)}</td>
                      <td className="numeric">
                        <Link
                          className="btn btn-secondary btn-small"
                          to={`/members/${member.id}`}
                          onClick={(event) => event.stopPropagation()}
                        >
                          Open
                        </Link>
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

      {showForm && (
        <MemberFormModal
          member={editing}
          onClose={() => setShowForm(false)}
          onSaved={() => result.reload()}
        />
      )}
    </div>
  );
}
