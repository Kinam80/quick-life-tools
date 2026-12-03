interface Option<T extends string> {
  value: T;
  label: string;
  icon?: string;
}

interface SegmentedControlProps<T extends string> {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  /** 한 줄에 보여 줄 개수 (기본: 옵션 수) */
  columns?: number;
}

export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  columns,
}: SegmentedControlProps<T>) {
  return (
    <div
      className="segmented"
      role="group"
      aria-label={ariaLabel}
      style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            className={`segment ${active ? "is-active" : ""}`.trim()}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
          >
            {option.icon ? (
              <span className="segment-icon" aria-hidden="true">
                {option.icon}
              </span>
            ) : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
