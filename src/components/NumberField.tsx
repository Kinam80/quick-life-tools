import type { ReactNode } from "react";

interface NumberFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  suffix?: ReactNode;
  prefix?: string;
  inputMode?: "numeric" | "decimal";
  autoFocus?: boolean;
  help?: string;
  /** 입력값이 올바르지 않을 때 보여 줄 안내 문구 */
  error?: string;
}

export default function NumberField({
  id,
  label,
  value,
  onChange,
  placeholder,
  suffix,
  prefix,
  inputMode = "decimal",
  autoFocus,
  help,
  error,
}: NumberFieldProps) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={`field-control ${error ? "has-error" : ""}`.trim()}>
        {prefix ? (
          <span className="field-affix" aria-hidden="true">
            {prefix}
          </span>
        ) : null}
        <input
          id={id}
          type="text"
          inputMode={inputMode}
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          autoFocus={autoFocus}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        {suffix}
      </div>
      {error ? (
        <p className="field-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
      {help ? <p className="field-help">{help}</p> : null}
    </div>
  );
}
