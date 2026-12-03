import type { Preset } from "../lib/units";

interface PresetChipsProps {
  presets: Preset[];
  onPick: (preset: Preset) => void;
  ariaLabel: string;
  activeLabel?: string | null;
}

export default function PresetChips({ presets, onPick, ariaLabel, activeLabel }: PresetChipsProps) {
  return (
    <div className="chip-row" role="group" aria-label={ariaLabel}>
      {presets.map((preset) => (
        <button
          key={`${preset.unitId}-${preset.value}-${preset.label}`}
          type="button"
          className={`chip ${activeLabel === preset.label ? "is-active" : ""}`.trim()}
          onClick={() => onPick(preset)}
        >
          {preset.label}
        </button>
      ))}
    </div>
  );
}
