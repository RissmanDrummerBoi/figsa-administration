import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { formatDate, formatDateTime, members, money, titleCase } from "../api";
import { useAuth } from "../auth";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DocumentActions, MemberCard } from "../components/Documents";
import { Icon } from "../components/Icon";
import { MemberFormModal } from "../components/MemberForm";
import { Modal } from "../components/Modal";
import { PageHeader } from "../components/PageHeader";
import { PaymentFormModal } from "../components/PaymentForm";
import { ErrorState, LoadingScreen } from "../components/State";
import { StatusPill } from "../components/Status";
import { useAsync } from "../hooks";
import { useToast } from "../toast";
import type { CardResponse } from "../types";

export function MemberDetailPage() {
  const params = useParams();
  const id = Number(params.id);
  const navigate = useNavigate();
  const { admin } = useAuth();
  const { notify } = useToast();
  const memberResult = useAsync(() => members.get(id), [id]);
  const [showEdit, setShowEdit] = useState(false);
  const [showRenew, setShowRenew] = useState(false);
  const [showDeactivate, setShowDeactivate] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [card, setCard] = useState<CardResponse | null>(null);
  const [cardBusy, setCardBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [cardError, setCardError] = useState("");

  if (memberResult.loading) return <LoadingScreen label="Loading member…" />;
  if (memberResult.error) {
    return (
      <ErrorState
        message={memberResult.error}
        onRetry={memberResult.reload}
        title="Member could not be loaded"
      />
    );
  }
  const member = memberResult.data;
  if (!member) return null;

  const openCard = async () => {
    setCardBusy(true);
    setCardError("");
    try {
      setCard(await members.card(member.id));
    } catch (error) {
      setCardError(error instanceof Error ? error.message : "The card could not be generated.");
    } finally {
      setCardBusy(false);
    }
  };

  const renew = async () => {
    const updated = await members.renew(member.id);
    notify(`Membership renewed to ${formatDate(updated.expiryDate)}.`);
    memberResult.reload();
  };

  const deactivate = async () => {
    await members.setStatus(member.id, true, reason.trim());
    notify("Member deactivated.");
    setReason("");
    memberResult.reload();
  };

  const activate = async () => {
    await members.setStatus(member.id, false);
    notify("Member activated.");
    memberResult.reload();
  };

  return (
    <div className="section-stack">
      <PageHeader
        title={member.fullName}
        subtitle={`Membership ${member.membershipNumber} · ${member.provinceName}`}
        actions={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => void openCard()} disabled={cardBusy}>
              <Icon name="card" size={16} /> {cardBusy ? "Preparing…" : "Digital card"}
            </button>
            <button className="btn btn-secondary" type="button" onClick={() => setShowPayment(true)}>
              <Icon name="receipt" size={16} /> Record payment
            </button>
            <button className="btn btn-secondary" type="button" onClick={() => setShowEdit(true)}>
              <Icon name="edit" size={16} /> Edit
            </button>
            <button className="btn btn-primary" type="button" onClick={() => setShowRenew(true)}>
              <Icon name="refresh" size={16} /> Renew
            </button>
          </>
        }
      />

      <div>
        <Link className="back-link" to="/members">
          <Icon name="arrowLeft" size={15} /> Back to membership
        </Link>
        <div className="card card-pad">
          <div className="flex items-center wrap gap-12" style={{ justifyContent: "space-between" }}>
            <div className="flex items-center wrap gap-12">
              <StatusPill value={member.status} />
              <StatusPill value={member.feeState} label={member.feeState === "paid" ? "Fee paid" : undefined} />
              <span className="small muted">Joined {formatDate(member.startDate)}</span>
              <span className="small muted">Expires {formatDate(member.expiryDate)}</span>
            </div>
            <div className="field-row">
              {member.deactivated ? (
                <button className="btn btn-secondary btn-small" type="button" onClick={() => void activate()}>
                  Activate member
                </button>
              ) : (
                <button className="btn btn-secondary btn-small" type="button" onClick={() => setShowDeactivate(true)}>
                  Deactivate
                </button>
              )}
              {admin?.role === "super" && (
                <button className="btn btn-danger btn-small" type="button" onClick={() => setShowDelete(true)}>
                  Delete
                </button>
              )}
            </div>
          </div>
          {member.deactivated && member.deactivatedReason && (
            <div className="alert alert-warning mt-16">
              <Icon name="info" size={18} />
              <span>Deactivated: {member.deactivatedReason}</span>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-2">
        <section className="card">
          <div className="card-header">
            <h2>Personal details</h2>
          </div>
          <div className="card-body">
            <dl className="detail-grid">
              <div className="detail-item">
                <dt>First name</dt>
                <dd>{member.firstName}</dd>
              </div>
              <div className="detail-item">
                <dt>Surname</dt>
                <dd>{member.lastName}</dd>
              </div>
              <div className="detail-item">
                <dt>Identification type</dt>
                <dd>{titleCase(member.idType)}</dd>
              </div>
              <div className="detail-item">
                <dt>Identification number</dt>
                <dd className="mono">{member.idNumber || "—"}</dd>
              </div>
              <div className="detail-item">
                <dt>Date of birth</dt>
                <dd>{formatDate(member.dateOfBirth)}</dd>
              </div>
              <div className="detail-item">
                <dt>Gender</dt>
                <dd>{member.gender ? titleCase(member.gender) : "Not specified"}</dd>
              </div>
              <div className="detail-item">
                <dt>Nationality</dt>
                <dd>{member.nationality || "—"}</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2>Contact and address</h2>
          </div>
          <div className="card-body">
            <dl className="detail-grid">
              <div className="detail-item">
                <dt>Phone</dt>
                <dd>{member.phone || "—"}</dd>
              </div>
              <div className="detail-item">
                <dt>Email</dt>
                <dd>{member.email || "—"}</dd>
              </div>
              <div className="detail-item">
                <dt>Address</dt>
                <dd>
                  {[member.addressLine1, member.addressLine2, member.suburb, member.city]
                    .filter(Boolean)
                    .join(", ") || "—"}
                </dd>
              </div>
              <div className="detail-item">
                <dt>Province</dt>
                <dd>{member.provinceName}</dd>
              </div>
              <div className="detail-item">
                <dt>District</dt>
                <dd>{member.districtName || "—"}</dd>
              </div>
              <div className="detail-item">
                <dt>Municipality</dt>
                <dd>{member.municipalityName || "—"}</dd>
              </div>
            </dl>
          </div>
        </section>
      </div>

      <div className="grid grid-2">
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Membership and fees</h2>
              <p>The annual membership fee is fixed for all provinces.</p>
            </div>
          </div>
          <div className="card-body">
            <dl className="detail-grid">
              <div className="detail-item">
                <dt>Membership number</dt>
                <dd className="mono strong">{member.membershipNumber}</dd>
              </div>
              <div className="detail-item">
                <dt>Start date</dt>
                <dd>{formatDate(member.startDate)}</dd>
              </div>
              <div className="detail-item">
                <dt>Expiry date</dt>
                <dd>{formatDate(member.expiryDate)}</dd>
              </div>
              <div className="detail-item">
                <dt>Membership fee</dt>
                <dd className="amount">{money(member.feeCents)}</dd>
              </div>
              <div className="detail-item">
                <dt>Amount paid</dt>
                <dd className="amount">{money(member.paidCents)}</dd>
              </div>
              <div className="detail-item">
                <dt>Outstanding</dt>
                <dd className="amount">{money(Math.max(0, member.feeCents - member.paidCents))}</dd>
              </div>
            </dl>
            {member.notes && (
              <>
                <hr className="divider" />
                <p className="small muted" style={{ whiteSpace: "pre-wrap" }}>
                  {member.notes}
                </p>
              </>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2>Payments</h2>
              <p>Payments recorded against this member.</p>
            </div>
            <button className="btn btn-secondary btn-small" type="button" onClick={() => setShowPayment(true)}>
              <Icon name="plus" size={15} /> Record
            </button>
          </div>
          <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
            {member.payments.length === 0 ? (
              <p className="small muted" style={{ padding: "16px 0" }}>
                No payments have been recorded yet.
              </p>
            ) : (
              <div className="list">
                {member.payments.map((payment) => (
                  <div className="list-item" key={payment.id}>
                    <div className="list-main">
                      <strong>{payment.receiptNumber}</strong>
                      <span>
                        {formatDate(payment.paidAt)} · {titleCase(payment.method)}
                        {payment.voided ? " · voided" : ""}
                      </span>
                    </div>
                    <span className="amount">{money(payment.amountCents)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <p className="small muted">
        Member record last updated {formatDateTime(member.updatedAt)}
        {member.createdByName ? ` · Registered by ${member.createdByName}` : ""}.
      </p>

      {showEdit && (
        <MemberFormModal
          member={member}
          onClose={() => setShowEdit(false)}
          onSaved={() => memberResult.reload()}
        />
      )}

      {showRenew && (
        <ConfirmDialog
          title="Renew membership"
          message={`Extend this membership by 12 months from ${formatDate(member.expiryDate)}. Renewal does not create a payment; record the fee separately.`}
          confirmLabel="Renew membership"
          onConfirm={renew}
          onClose={() => setShowRenew(false)}
        />
      )}

      {showDeactivate && (
        <ConfirmDialog
          title="Deactivate member"
          message="The member will no longer be shown as active. The record and its payment history are kept."
          confirmLabel="Deactivate member"
          danger
          onConfirm={deactivate}
          onClose={() => {
            setShowDeactivate(false);
            setReason("");
          }}
        >
          <label className="field">
            <span className="field-label">Reason (optional)</span>
            <textarea
              className="textarea"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Why is this membership being deactivated?"
            />
          </label>
        </ConfirmDialog>
      )}

      {showDelete && (
        <ConfirmDialog
          title="Delete member"
          message="This permanently removes the member record. Records with payments cannot be deleted. Deactivation is usually the safer option."
          confirmLabel="Delete permanently"
          danger
          onConfirm={async () => {
            await members.remove(member.id);
            notify("Member deleted.");
            navigate("/members");
          }}
          onClose={() => setShowDelete(false)}
        />
      )}

      {showPayment && (
        <PaymentFormModal
          preset={{ category: "membership", member: member.id, amountCents: Math.max(0, member.feeCents - member.paidCents) }}
          onClose={() => setShowPayment(false)}
          onSaved={() => memberResult.reload()}
        />
      )}

      {(card || cardError) && (
        <Modal
          title="Digital membership card"
          description={card ? `Issued ${formatDate(card.issuedAt)}.` : undefined}
          onClose={() => {
            setCard(null);
            setCardError("");
          }}
          width="wide"
          footer={
            card ? (
              <DocumentActions
                onClose={() => {
                  setCard(null);
                  setCardError("");
                }}
              />
            ) : (
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => {
                  setCard(null);
                  setCardError("");
                }}
              >
                Close
              </button>
            )
          }
        >
          {cardError && <div className="alert alert-error">{cardError}</div>}
          {card && <MemberCard card={card} />}
        </Modal>
      )}
    </div>
  );
}
