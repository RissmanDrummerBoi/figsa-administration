import { useState } from "react";
import type { ReactNode } from "react";
import { useToast } from "../toast";
import { Modal } from "./Modal";

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Action could not be completed.", "error");
      setBusy(false);
    }
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      width="narrow"
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy} type="button">
            Cancel
          </button>
          <button
            className={`btn ${danger ? "btn-danger" : "btn-primary"}`}
            onClick={() => void run()}
            disabled={busy}
            type="button"
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ color: "var(--ink-soft)" }}>{message}</p>
      {children && <div className="mt-16">{children}</div>}
    </Modal>
  );
}
