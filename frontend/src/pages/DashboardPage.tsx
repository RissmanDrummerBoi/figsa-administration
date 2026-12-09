import { Link } from "react-router-dom";
import { formatDate, money, reports } from "../api";
import { useAuth } from "../auth";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { ErrorState, SkeletonRows } from "../components/State";
import { StatCard } from "../components/Status";
import { useAsync } from "../hooks";

const tiles = [
  {
    to: "/members",
    icon: "members",
    label: "Membership",
    description: "Register members, renew membership, manage status and issue digital cards.",
  },
  {
    to: "/provinces",
    icon: "map",
    label: "Provinces",
    description: "View the nine provincial structures and the records registered in each province.",
  },
  {
    to: "/geography",
    icon: "building",
    label: "Districts and municipalities",
    description: "Maintain the district and municipal structure used for member addresses.",
  },
  {
    to: "/codes",
    icon: "medal",
    label: "Sporting codes",
    description: "Manage codes and register them in a province with the applicable fees.",
  },
  {
    to: "/teams",
    icon: "shield",
    label: "Teams",
    description: "Register teams under a sporting code and track their registration payments.",
  },
  {
    to: "/players",
    icon: "user",
    label: "Players",
    description: "Register players within teams and manage their registration status.",
  },
  {
    to: "/events",
    icon: "calendar",
    label: "Events and competitions",
    description: "Plan events, capture fixtures and record competition results.",
  },
  {
    to: "/scores",
    icon: "trophy",
    label: "Scores and results",
    description: "Capture match scores, follow live fixtures and review standings for each competition.",
  },
  {
    to: "/payments",
    icon: "receipt",
    label: "Payments and reports",
    description: "Record payments and receipts, view outstanding fees and export reports.",
  },
  {
    to: "/admin",
    icon: "settings",
    label: "System administration",
    description: "Organisation details, administrator accounts, audit trail and account security.",
  },
];

export function DashboardPage() {
  const { admin, settings } = useAuth();
  const summary = useAsync(() => reports.summary());

  if (!admin) return null;
  const isSuper = admin.role === "super";
  const today = new Date().toLocaleDateString("en-ZA", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="section-stack">
      <section className="hero">
        <div>
          <h1>Welcome, {admin.name.split(" ")[0]}</h1>
          <p>
            {isSuper
              ? "National overview of membership, sport structures, competitions and revenue."
              : `Provincial overview for ${admin.provinceName}. Your access is limited to records in this province.`}
          </p>
          <div className="hero-meta">
            <div>
              <strong>{today}</strong>
              <span>Today</span>
            </div>
            <div>
              <strong>{isSuper ? "All provinces" : admin.provinceName}</strong>
              <span>Access scope</span>
            </div>
            <div>
              <strong>{money(settings.membershipFeeCents)}</strong>
              <span>Annual membership fee</span>
            </div>
          </div>
        </div>
        <div className="hero-actions">
          <Link className="btn btn-secondary" to="/members">
            <Icon name="members" size={17} /> Membership register
          </Link>
          <Link className="btn btn-secondary" to="/payments">
            <Icon name="receipt" size={17} /> Record a payment
          </Link>
        </div>
      </section>

      <section aria-labelledby="summary-heading">
        <div className="flex items-center wrap gap-12 mb-16" style={{ justifyContent: "space-between" }}>
          <h2 id="summary-heading">At a glance</h2>
          {summary.data && (
            <span className="small muted">
              Membership fee fixed at {money(summary.data.members ? settings.membershipFeeCents : settings.membershipFeeCents)} per
              member for 12 months
            </span>
          )}
        </div>

        {summary.loading && (
          <div className="card">
            <SkeletonRows rows={2} columns={4} />
          </div>
        )}
        {summary.error && <ErrorState message={summary.error} onRetry={summary.reload} />}
        {summary.data && (
          <>
            <div className="grid grid-4">
              <StatCard
                label="Members"
                value={summary.data.members.total}
                note={`${summary.data.members.active} active · ${summary.data.members.expired} expired`}
                tone="accent"
                icon="members"
              />
              <StatCard
                label="Teams"
                value={summary.data.teams}
                note={`${summary.data.players} registered players`}
                icon="shield"
              />
              <StatCard
                label="Sporting codes"
                value={summary.data.codes}
                note={`${summary.data.events} events recorded`}
                icon="medal"
              />
              <StatCard
                label="Revenue recorded"
                value={money(summary.data.revenue.allCents)}
                note={`${money(summary.data.revenue.monthCents)} this month`}
                tone="gold"
                icon="chart"
              />
            </div>

            <div className="grid grid-2 mt-16">
              <div className="card">
                <div className="card-header">
                  <div>
                    <h3>Outstanding fees</h3>
                    <p>Records where the configured fee has not been fully paid.</p>
                  </div>
                  <Link className="btn btn-secondary btn-small" to="/reports">
                    View report
                  </Link>
                </div>
                <div className="card-body">
                  <dl className="grid grid-3" style={{ margin: 0 }}>
                    <div className="detail-item">
                      <dt>Members</dt>
                      <dd className="strong" style={{ fontSize: "1.35rem" }}>
                        {summary.data.outstanding.members}
                      </dd>
                    </div>
                    <div className="detail-item">
                      <dt>Teams</dt>
                      <dd className="strong" style={{ fontSize: "1.35rem" }}>
                        {summary.data.outstanding.teams}
                      </dd>
                    </div>
                    <div className="detail-item">
                      <dt>Players</dt>
                      <dd className="strong" style={{ fontSize: "1.35rem" }}>
                        {summary.data.outstanding.players}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div>
                    <h3>Recent payments</h3>
                    <p>Latest receipts recorded in your access scope.</p>
                  </div>
                  <Link className="btn btn-secondary btn-small" to="/payments">
                    All payments
                  </Link>
                </div>
                <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
                  {summary.data.recentPayments.length === 0 ? (
                    <p className="muted small" style={{ padding: "18px 0" }}>
                      No payments have been recorded yet.
                    </p>
                  ) : (
                    <div className="list">
                      {summary.data.recentPayments.map((payment) => (
                        <div className="list-item" key={payment.id}>
                          <div className="list-main">
                            <strong>{payment.payerName || "Payment"}</strong>
                            <span>
                              {payment.receiptNumber} · {formatDate(payment.paidAt)}
                            </span>
                          </div>
                          <span className="amount">{money(payment.amountCents)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="areas-heading">
        <PageHeader
          title="Administration areas"
          subtitle="Choose an area to open. Every section is available from this dashboard and the main menu."
        />
        <div className="tile-grid" id="areas-heading">
          {tiles.map((tile) => (
            <Link className="dashboard-tile" to={tile.to} key={tile.to}>
              <span className="tile-icon">
                <Icon name={tile.icon} size={21} />
              </span>
              <span style={{ flex: 1 }}>
                <strong>{tile.label}</strong>
                <span>{tile.description}</span>
              </span>
              <Icon className="tile-arrow" name="chevronRight" size={18} />
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
