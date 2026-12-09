import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { download, formatDate, geography, money, payments, titleCase } from "../api";
import { useAuth } from "../auth";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DocumentActions, ReceiptView } from "../components/Documents";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { PageHeader } from "../components/PageHeader";
import { PaymentFormModal, paymentCategories, paymentMethods, type PaymentPreset } from "../components/PaymentForm";
import { EmptyState, ErrorState, Pagination, SkeletonRows } from "../components/State";
import { StatusPill } from "../components/Status";
import { useAsync, useDebounced } from "../hooks";
import { useToast } from "../toast";
import type { Payment, Province, ReceiptResponse } from "../types";

export function PaymentsPage() {
  const { admin } = useAuth();
  const { notify } = useToast();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [method, setMethod] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [provinceId, setProvinceId] = useState("");
  const [voided, setVoided] = useState("");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [preset, setPreset] = useState<PaymentPreset | undefined>();
  const [voidTarget, setVoidTarget] = useState<Payment | null>(null);
  const [receipt, setReceipt] = useState<ReceiptResponse | null>(null);
  const [receiptError, setReceiptError] = useState("");
  const [provinces, setProvinces] = useState<Province[]>([]);
  const debounced = useDebounced(query);

  const result = useAsync(
    () =>
      payments.list({
        q: debounced,
        category: category || undefined,
        method: method || undefined,
        from: from || undefined,
        to: to || undefined,
        provinceId: provinceId || undefined,
        voided: voided || undefined,
        page,
        pageSize: 25,
      }),
    [debounced, category, method, from, to, provinceId, voided, page],
  );

  useEffect(() => {
    void geography.provinces().then(setProvinces).catch(() => setProvinces([]));
  }, []);

  const isSuper = admin?.role === "super";

  const openReceipt = async (payment: Payment) => {
    setReceiptError("");
    try {
      setReceipt(await payments.receipt(payment.id));
    } catch (error) {
      setReceiptError(error instanceof Error ? error.message : "The receipt could not be loaded.");
    }
  };

  const exportCsv = async () => {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (category) params.set("category", category);
    await download(`/exports/payments.csv${params.toString() ? `?${params.toString()}` : ""}`, "figsa-payments.csv");
  };

  return (
    <div className="section-stack">
      <PageHeader
        title="Payments and reports"
        subtitle="Record payments, issue receipts, void incorrect entries and export financial reports."
        actions={
          <>
            <Link className="btn btn-secondary" to="/reports">
              <Icon name="chart" size={16} /> Reports
            </Link>
            <button className="btn btn-secondary" type="button" onClick={() => void exportCsv()}>
              <Icon name="download" size={16} /> Export CSV
            </button>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                setPreset(undefined);
                setShowForm(true);
              }}
            >
              <Icon name="plus" size={17} /> Record payment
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
                placeholder="Search receipt, reference, payer"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                aria-label="Search payments"
              />
            </div>
            <select
              className="select"
              value={category}
              onChange={(event) => {
                setCategory(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by category"
            >
              <option value="">All categories</option>
              {paymentCategories.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            <select
              className="select"
              value={method}
              onChange={(event) => {
                setMethod(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by method"
            >
              <option value="">All methods</option>
              {paymentMethods.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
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
                {provinces.map((province) => (
                  <option key={province.id} value={province.id}>
                    {province.name}
                  </option>
                ))}
              </select>
            )}
            <select
              className="select"
              value={voided}
              onChange={(event) => {
                setVoided(event.target.value);
                setPage(1);
              }}
              aria-label="Filter by void status"
            >
              <option value="">All records</option>
              <option value="false">Valid only</option>
              <option value="true">Voided only</option>
            </select>
          </div>
          <div className="toolbar" style={{ marginTop: 10 }}>
            <label className="small muted" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              From
              <input
                className="input"
                type="date"
                value={from}
                onChange={(event) => {
                  setFrom(event.target.value);
                  setPage(1);
                }}
                aria-label="From date"
              />
            </label>
            <label className="small muted" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              To
              <input
                className="input"
                type="date"
                value={to}
                onChange={(event) => {
                  setTo(event.target.value);
                  setPage(1);
                }}
                aria-label="To date"
              />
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
          </div>

          {result.loading && <SkeletonRows rows={6} columns={6} />}
          {result.error && <ErrorState message={result.error} onRetry={result.reload} />}
          {result.data && result.data.results.length === 0 && (
            <EmptyState
              icon="receipt"
              title="No payments match these filters"
              description="Record a payment against a member, team, player or code registration."
              action={
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => {
                    setPreset(undefined);
                    setShowForm(true);
                  }}
                >
                  <Icon name="plus" size={16} /> Record payment
                </button>
              }
            />
          )}
          {result.data && result.data.results.length > 0 && (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Receipt</th>
                    <th>Payer</th>
                    <th>Payment for</th>
                    <th>Province</th>
                    <th>Method</th>
                    <th>Amount</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.results.map((payment) => (
                    <tr key={payment.id}>
                      <td className="mono cell-title">{payment.receiptNumber}</td>
                      <td>
                        <div className="cell-title">{payment.payerName || "—"}</div>
                        <div className="cell-sub">{payment.reference || "No reference"}</div>
                      </td>
                      <td>{titleCase(payment.category)}</td>
                      <td>{payment.provinceName || "—"}</td>
                      <td>{titleCase(payment.method)}</td>
                      <td className="amount">{money(payment.amountCents)}</td>
                      <td>{formatDate(payment.paidAt)}</td>
                      <td>
                        <StatusPill value={payment.voided ? "voided" : "paid"} />
                      </td>
                      <td className="numeric">
                        <div className="field-row" style={{ justifyContent: "flex-end" }}>
                          <button
                            className="btn btn-ghost btn-small"
                            type="button"
                            onClick={() => void openReceipt(payment)}
                          >
                            <Icon name="eye" size={15} /> Receipt
                          </button>
                          {!payment.voided && (
                            <button
                              className="btn btn-ghost btn-small"
                              type="button"
                              onClick={() => setVoidTarget(payment)}
                            >
                              <Icon name="close" size={15} /> Void
                            </button>
                          )}
                        </div>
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

      <div className="notice-strip">
        <Icon name="info" size={17} />
        <span>Payments are never edited or deleted. A mistake is corrected by voiding the original payment and recording a new one.</span>
      </div>

      {showForm && (
        <PaymentFormModal
          preset={preset}
          onClose={() => setShowForm(false)}
          onSaved={() => result.reload()}
        />
      )}

      {voidTarget && (
        <ConfirmDialog
          title="Void payment"
          message={`Void receipt ${voidTarget.receiptNumber} for ${money(voidTarget.amountCents)}? The record stays visible but no longer counts towards paid totals.`}
          confirmLabel="Void payment"
          danger
          onConfirm={async () => {
            await payments.void(voidTarget.id);
            notify("Payment voided.");
            result.reload();
          }}
          onClose={() => setVoidTarget(null)}
        />
      )}

      {(receipt || receiptError) && (
        <Modal
          title="Payment receipt"
          description={receipt ? receipt.payment.receiptNumber : undefined}
          onClose={() => {
            setReceipt(null);
            setReceiptError("");
          }}
          width="wide"
          footer={
            receipt ? (
              <DocumentActions
                onClose={() => {
                  setReceipt(null);
                  setReceiptError("");
                }}
              />
            ) : (
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => {
                  setReceipt(null);
                  setReceiptError("");
                }}
              >
                Close
              </button>
            )
          }
        >
          {receiptError && <div className="alert alert-error">{receiptError}</div>}
          {receipt && <ReceiptView receipt={receipt} />}
        </Modal>
      )}
    </div>
  );
}
