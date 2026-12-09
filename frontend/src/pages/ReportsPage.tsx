import { useState } from "react";
import { download, formatDate, money, reports, titleCase } from "../api";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { EmptyState, ErrorState, SkeletonRows } from "../components/State";
import { StatCard } from "../components/Status";
import { useAsync } from "../hooks";

type Tab = "membership" | "revenue" | "outstanding";

export function ReportsPage() {
  const [tab, setTab] = useState<Tab>("membership");

  return (
    <div className="section-stack">
      <PageHeader
        title="Reports"
        subtitle="Membership, revenue and outstanding-fee reports within your access scope."
      />

      <div className="tabs" role="tablist" aria-label="Report types">
        <button
          className={`tab${tab === "membership" ? " active" : ""}`}
          type="button"
          role="tab"
          aria-selected={tab === "membership"}
          onClick={() => setTab("membership")}
        >
          Membership
        </button>
        <button
          className={`tab${tab === "revenue" ? " active" : ""}`}
          type="button"
          role="tab"
          aria-selected={tab === "revenue"}
          onClick={() => setTab("revenue")}
        >
          Revenue
        </button>
        <button
          className={`tab${tab === "outstanding" ? " active" : ""}`}
          type="button"
          role="tab"
          aria-selected={tab === "outstanding"}
          onClick={() => setTab("outstanding")}
        >
          Outstanding fees
        </button>
      </div>

      {tab === "membership" && <MembershipPanel />}
      {tab === "revenue" && <RevenuePanel />}
      {tab === "outstanding" && <OutstandingPanel />}
    </div>
  );
}

function MembershipPanel() {
  const result = useAsync(() => reports.membership());

  return (
    <div className="section-stack">
      {result.loading && (
        <div className="card">
          <SkeletonRows rows={5} columns={4} />
        </div>
      )}
      {result.error && <ErrorState message={result.error} onRetry={result.reload} />}
      {result.data && (
        <>
          <section className="card">
            <div className="card-header">
              <div>
                <h2>Membership by province</h2>
                <p>Active means not deactivated and within the 12-month term. Expired means the term has ended.</p>
              </div>
            </div>
            <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Province</th>
                      <th className="numeric">Total</th>
                      <th className="numeric">Active</th>
                      <th className="numeric">Expired</th>
                      <th className="numeric">Deactivated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.data.byProvince.map((row) => (
                      <tr key={row.provinceId}>
                        <td className="cell-title">{row.provinceName}</td>
                        <td className="numeric">{row.total}</td>
                        <td className="numeric">{row.active}</td>
                        <td className="numeric">{row.expired}</td>
                        <td className="numeric">{row.inactive}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <div className="grid grid-2">
            <section className="card">
              <div className="card-header">
                <h2>By gender</h2>
              </div>
              <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
                {result.data.byGender.length === 0 ? (
                  <p className="small muted" style={{ padding: "16px 0" }}>
                    No membership records yet.
                  </p>
                ) : (
                  <div className="list">
                    {result.data.byGender.map((row) => (
                      <div className="list-item" key={row.gender || "unspecified"}>
                        <span>{row.gender ? titleCase(row.gender) : "Not specified"}</span>
                        <span className="strong">{row.total}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <h2>Age bands</h2>
              </div>
              <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
                <div className="list">
                  {result.data.ageBands.map((row) => (
                    <div className="list-item" key={row.band}>
                      <span>{row.band}</span>
                      <span className="strong">{row.total}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>

          <section className="card">
            <div className="card-header">
              <div>
                <h2>Largest districts</h2>
                <p>Top districts by membership count.</p>
              </div>
            </div>
            <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
              {result.data.byDistrict.length === 0 ? (
                <p className="small muted" style={{ padding: "16px 0" }}>
                  No district membership data has been captured yet.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>District</th>
                        <th>Province</th>
                        <th className="numeric">Members</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.data.byDistrict.map((row) => (
                        <tr key={`${row.provinceName}-${row.districtName}`}>
                          <td className="cell-title">{row.districtName}</td>
                          <td>{row.provinceName}</td>
                          <td className="numeric">{row.total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function RevenuePanel() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const result = useAsync(() => reports.revenue({ from: from || undefined, to: to || undefined }), [from, to]);

  return (
    <div className="section-stack">
      <div className="card">
        <div className="card-body">
          <div className="toolbar">
            <label className="small muted" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              From
              <input className="input" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className="small muted" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              To
              <input className="input" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </label>
            {(from || to) && (
              <button
                className="btn btn-ghost btn-small"
                type="button"
                onClick={() => {
                  setFrom("");
                  setTo("");
                }}
              >
                Clear dates
              </button>
            )}
            <span className="toolbar-spacer" />
            <button
              className="btn btn-secondary btn-small"
              type="button"
              onClick={() => void download("/exports/payments.csv", "figsa-payments.csv")}
            >
              <Icon name="download" size={15} /> Export payments
            </button>
          </div>
        </div>
      </div>

      {result.loading && (
        <div className="card">
          <SkeletonRows rows={5} columns={4} />
        </div>
      )}
      {result.error && <ErrorState message={result.error} onRetry={result.reload} />}
      {result.data && (
        <>
          <div className="grid grid-3">
            <StatCard label="Total recorded" value={money(result.data.totalCents)} tone="gold" icon="chart" />
            <StatCard label="Payment categories" value={result.data.byCategory.length} icon="receipt" />
            <StatCard label="Months with income" value={result.data.byMonth.length} icon="calendar" />
          </div>

          <div className="grid grid-2">
            <section className="card">
              <div className="card-header">
                <h2>By category</h2>
              </div>
              <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
                {result.data.byCategory.length === 0 ? (
                  <p className="small muted" style={{ padding: "16px 0" }}>
                    No valid payments in this period.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="data">
                      <thead>
                        <tr>
                          <th>Category</th>
                          <th className="numeric">Payments</th>
                          <th className="numeric">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.data.byCategory.map((row) => (
                          <tr key={row.category}>
                            <td className="cell-title">{titleCase(row.category)}</td>
                            <td className="numeric">{row.count}</td>
                            <td className="amount">{money(row.totalCents)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>

            <section className="card">
              <div className="card-header">
                <h2>By method</h2>
              </div>
              <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
                {result.data.byMethod.length === 0 ? (
                  <p className="small muted" style={{ padding: "16px 0" }}>
                    No valid payments in this period.
                  </p>
                ) : (
                  <div className="list">
                    {result.data.byMethod.map((row) => (
                      <div className="list-item" key={row.method}>
                        <span>{titleCase(row.method)}</span>
                        <span className="amount">{money(row.totalCents)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          <section className="card">
            <div className="card-header">
              <div>
                <h2>By month</h2>
                <p>Voided payments are excluded from all revenue totals.</p>
              </div>
            </div>
            <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
              {result.data.byMonth.length === 0 ? (
                <EmptyState icon="chart" title="No revenue in this period" description="Adjust the date range or record a payment." />
              ) : (
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Month</th>
                        <th className="numeric">Payments</th>
                        <th className="numeric">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.data.byMonth.map((row) => (
                        <tr key={row.month}>
                          <td className="cell-title">{formatDate(row.month)}</td>
                          <td className="numeric">{row.count}</td>
                          <td className="amount">{money(row.totalCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function OutstandingPanel() {
  const result = useAsync(() => reports.outstanding());

  return (
    <div className="section-stack">
      {result.loading && (
        <div className="card">
          <SkeletonRows rows={6} columns={5} />
        </div>
      )}
      {result.error && <ErrorState message={result.error} onRetry={result.reload} />}
      {result.data && (
        <>
          <div className="grid grid-2">
            <StatCard label="Records with a balance" value={result.data.totals.count} icon="alert" />
            <StatCard label="Total outstanding" value={money(result.data.totals.outstandingCents)} tone="gold" icon="receipt" />
          </div>

          <section className="card">
            <div className="card-header">
              <div>
                <h2>Outstanding fees</h2>
                <p>Members, teams and players whose configured fee has not been fully paid.</p>
              </div>
              <button
                className="btn btn-secondary btn-small"
                type="button"
                onClick={() => void download("/exports/outstanding.csv", "figsa-outstanding.csv")}
              >
                <Icon name="download" size={15} /> Export
              </button>
            </div>
            <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
              {result.data.rows.length === 0 ? (
                <EmptyState
                  icon="check"
                  title="No outstanding fees"
                  description="Every record with a configured fee has been paid in full."
                />
              ) : (
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th>Name</th>
                        <th>Context</th>
                        <th>Province</th>
                        <th className="numeric">Fee</th>
                        <th className="numeric">Paid</th>
                        <th className="numeric">Outstanding</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.data.rows.map((row) => (
                        <tr key={`${row.type}-${row.id}`}>
                          <td>
                            <span className={`pill ${row.type === "member" ? "pill-blue" : "pill-grey"}`}>
                              {titleCase(row.type)}
                            </span>
                          </td>
                          <td className="cell-title">{row.name}</td>
                          <td>{row.context}</td>
                          <td>{row.province}</td>
                          <td className="amount">{money(row.feeCents)}</td>
                          <td className="amount">{money(row.paidCents)}</td>
                          <td className="amount strong">{money(row.outstandingCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
