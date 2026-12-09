import type { ReactNode } from "react";

export function Field({
  label,
  htmlFor,
  required = false,
  error,
  hint,
  children,
  className = "",
}: {
  label?: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`field${error ? " has-error" : ""} ${className}`.trim()}>
      {label && (
        <label htmlFor={htmlFor}>
          {label}
          {required && <span className="required"> *</span>}
        </label>
      )}
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}

export function FormSection({ children }: { children: ReactNode }) {
  return <div className="form-section-title">{children}</div>;
}
