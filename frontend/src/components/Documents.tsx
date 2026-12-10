import { formatDate, money, titleCase } from "../api";
import type { CardResponse, ReceiptResponse } from "../types";
import { Icon } from "./Icon";
import { StatusPill } from "./Status";

export function MemberCard({ card }: { card: CardResponse }) {
  const { member, organisation, issuedAt } = card;
  return (
    <div className="member-card print-sheet">
      <div className="member-card-head">
        <img src="/brand/figsa-logo.jpg" alt="" />
        <div>
          <strong>{organisation.name || "Federation of Indigenous Games South Africa"}</strong>
          <span>{organisation.abbreviation || "FIGSA"} · Membership card</span>
        </div>
      </div>
      <div className="member-card-body">
        <div className="member-card-number">{member.membershipNumber}</div>
        <div className="member-card-name">
          {member.firstName} {member.lastName}
        </div>
        <dl className="member-card-grid">
          <div>
            <dt>Province</dt>
            <dd>{member.provinceName}</dd>
          </div>
          <div>
            <dt>Membership status</dt>
            <dd>
              <StatusPill value={member.status} />
            </dd>
          </div>
          <div>
            <dt>Member since</dt>
            <dd>{formatDate(member.startDate)}</dd>
          </div>
          <div>
            <dt>Valid until</dt>
            <dd>{formatDate(member.expiryDate)}</dd>
          </div>
          <div>
            <dt>Identification</dt>
            <dd>{member.idNumber ? `${titleCase(member.idType)} · ${member.idNumber}` : "Not recorded"}</dd>
          </div>
          <div>
            <dt>Nationality</dt>
            <dd>{member.nationality || "—"}</dd>
          </div>
        </dl>
        <div className="member-card-foot">
          <span>Issued {formatDate(issuedAt)}</span>
          <span>{organisation.supportEmail || "Contact your provincial administrator"}</span>
        </div>
      </div>
    </div>
  );
}

export function ReceiptView({ receipt }: { receipt: ReceiptResponse }) {
  const { payment, organisation } = receipt;
  return (
    <div className="receipt print-sheet">
      <div className="receipt-head">
        <div>
          <strong>{organisation.name || "Federation of Indigenous Games South Africa"}</strong>
          <span>{organisation.abbreviation || "FIGSA"} · Official payment receipt</span>
          {organisation.supportEmail && <span>{organisation.supportEmail}</span>}
          {organisation.supportPhone && <span>{organisation.supportPhone}</span>}
        </div>
        <div className="receipt-number">
          <span>Receipt number</span>
          <strong>{payment.receiptNumber}</strong>
          <span>{formatDate(payment.paidAt)}</span>
        </div>
      </div>

      <div className="receipt-amount">
        <span>Amount received</span>
        <strong>{money(payment.amountCents)}</strong>
      </div>

      <table>
        <tbody>
          <tr>
            <td>Received from</td>
            <td>{payment.payerName || "—"}</td>
          </tr>
          <tr>
            <td>Payment for</td>
            <td>{titleCase(payment.category)}</td>
          </tr>
          <tr>
            <td>Province</td>
            <td>{payment.provinceName || "—"}</td>
          </tr>
          <tr>
            <td>Method</td>
            <td>{titleCase(payment.method)}</td>
          </tr>
          <tr>
            <td>Reference</td>
            <td>{payment.reference || "—"}</td>
          </tr>
          <tr>
            <td>Recorded by</td>
            <td>{payment.recordedByName || "—"}</td>
          </tr>
          {payment.note && (
            <tr>
              <td>Note</td>
              <td>{payment.note}</td>
            </tr>
          )}
        </tbody>
      </table>

      {payment.voided && (
        <div className="void-stamp">VOIDED</div>
      )}

      <div className="receipt-foot">
        This receipt is issued from the FIGSA organisation database. Keep it as proof of payment. Payments marked
        voided are no longer valid. Queries can be directed to the provincial administrator.
      </div>
    </div>
  );
}

export function DocumentActions({ onClose }: { onClose: () => void }) {
  return (
    <>
      <button className="btn btn-secondary" type="button" onClick={onClose}>
        Close
      </button>
      <button className="btn btn-primary" type="button" onClick={() => window.print()}>
        <Icon name="print" size={16} /> Print
      </button>
    </>
  );
}
