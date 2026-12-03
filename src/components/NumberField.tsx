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
}: NumberFieldProps) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field-control">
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
          onChange={(event) => onChange(event.target.value)}
        />
        {suffix}
      </div>
      {help ? <p className="field-help">{help}</p> : null}
    </div>
  );
}
