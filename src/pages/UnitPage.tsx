import { useEffect, useMemo, useState } from "react";
import AdSlot from "../components/AdSlot";
import CopyButton from "../components/CopyButton";
import CrossToolLink from "../components/CrossToolLink";
import PresetChips from "../components/PresetChips";
import ResultCard from "../components/ResultCard";
import SegmentedControl from "../components/SegmentedControl";
import ToolGuide from "../components/ToolGuide";
import ToolHeader from "../components/ToolHeader";
import { parseNumberInput, numberInputMessage } from "../lib/format";
import { TOOL_GUIDES } from "../lib/toolGuides";
import { pushRecentTool } from "../lib/storage";
import { usePageMeta } from "../lib/seo";
import { TOOL_MAP } from "../lib/tools";
import {
  convertUnit,
  formatUnitValue,
  getCategory,
  getUnit,
  pyeongSummary,
  UNIT_CATEGORIES,
  type Preset,
  type UnitCategory,
} from "../lib/units";

const TOOL = TOOL_MAP.unit;
type Side = "from" | "to";

export default function UnitPage() {
  usePageMeta({ title: `${TOOL.title} · 퀵생활도구`, description: TOOL.description });

  const [category, setCategory] = useState<UnitCategory>("area");
  const def = getCategory(category);
  const [fromId, setFromId] = useState(def.defaultFrom);
  const [toId, setToId] = useState(def.defaultTo);
  const [draft, setDraft] = useState<{ value: string; side: Side }>({
    value: String(def.presets[0]?.value ?? ""),
    side: "from",
  });
  const [activePreset, setActivePreset] = useState<string | null>(def.presets[0]?.label ?? null);

  useEffect(() => {
    pushRecentTool("unit");
  }, []);

  const parsed = parseNumberInput(draft.value);
  const fromUnit = getUnit(category, fromId) ?? def.units[0];
  const toUnit = getUnit(category, toId) ?? def.units[1];
  const converted =
    parsed === null
      ? null
      : draft.side === "from"
        ? convertUnit(category, parsed, fromId, toId)
        : convertUnit(category, parsed, toId, fromId);

  const fromDisplay =
    draft.side === "from"
      ? draft.value
      : converted === null
        ? ""
        : formatUnitValue(converted, fromId);
  const toDisplay =
    draft.side === "to" ? draft.value : converted === null ? "" : formatUnitValue(converted, toId);

  const hasValue = parsed !== null;
  const inputError = numberInputMessage(draft.value);

  const hint = useMemo(() => {
    if (category === "area") {
      return "1평 = 3.3058㎡ · 전용면적 59㎡는 약 17.8평, 84㎡는 약 25.4평이에요.";
    }
    if (category === "length") {
      return "1인치 = 2.54cm · 1피트 = 30.48cm · 1마일 = 1.609km";
    }
    if (category === "weight") {
      return "1온스 = 28.35g · 1파운드 = 453.59g (약 0.45kg)";
    }
    return "화씨 32°F = 섭씨 0°C · 체온 36.5°C = 97.7°F";
  }, [category]);

  const handleCategory = (next: UnitCategory) => {
    const nextDef = getCategory(next);
    setCategory(next);
    setFromId(nextDef.defaultFrom);
    setToId(nextDef.defaultTo);
    setDraft({ value: String(nextDef.presets[0]?.value ?? ""), side: "from" });
    setActivePreset(nextDef.presets[0]?.label ?? null);
  };

  const handlePreset = (preset: Preset) => {
    if (preset.unitId === toId) {
      setToId(fromId);
    }
    setFromId(preset.unitId);
    setDraft({ value: String(preset.value), side: "from" });
    setActivePreset(preset.label);
  };

  /** 같은 단위 종류의 처음 상태로 되돌립니다. */
  const resetValues = () => {
    const current = getCategory(category);
    setFromId(current.defaultFrom);
    setToId(current.defaultTo);
    setDraft({ value: String(current.presets[0]?.value ?? ""), side: "from" });
    setActivePreset(current.presets[0]?.label ?? null);
  };

  const swapUnits = () => {
    setFromId(toId);
    setToId(fromId);
    setDraft({ value: toDisplay || draft.value, side: draft.side });
    setActivePreset(null);
  };

  const changeUnit = (side: Side, unitId: string) => {
    if (side === "from") {
      if (unitId === toId) setToId(fromId);
      setFromId(unitId);
    } else {
      if (unitId === fromId) setFromId(toId);
      setToId(unitId);
    }
    setActivePreset(null);
  };

  const copyText =
    hasValue && converted !== null
      ? `${fromDisplay} ${fromUnit?.symbol ?? ""} = ${toDisplay} ${toUnit?.symbol ?? ""}`
      : "";

  return (
    <div className="page tool-page">
      <ToolHeader icon={TOOL.icon} title={TOOL.shortTitle} />

      <section className="panel">
        <SegmentedControl
          ariaLabel="단위 종류"
          value={category}
          onChange={handleCategory}
          columns={4}
          options={UNIT_CATEGORIES.map((item) => ({
            value: item.id,
            label: item.label,
            icon: item.icon,
          }))}
        />

        <div className="unit-row">
          <div className="unit-box">
            <label htmlFor="unit-from">변환 전</label>
            <input
              id="unit-from"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={fromDisplay}
              placeholder={def.placeholder}
              aria-invalid={inputError ? true : undefined}
              aria-describedby={inputError ? "unit-input-error" : undefined}
              onChange={(event) => {
                setDraft({ value: event.target.value, side: "from" });
                setActivePreset(null);
              }}
            />
            <select
              aria-label="변환 전 단위"
              value={fromId}
              onChange={(event) => changeUnit("from", event.target.value)}
            >
              {def.units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.label} ({unit.symbol})
                </option>
              ))}
            </select>
          </div>

          <button type="button" className="swap-button" onClick={swapUnits} aria-label="단위 맞바꾸기">
            ⇅
          </button>

          <div className="unit-box">
            <label htmlFor="unit-to">변환 후</label>
            <input
              id="unit-to"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={toDisplay}
              placeholder={def.placeholder}
              aria-invalid={inputError ? true : undefined}
              aria-describedby={inputError ? "unit-input-error" : undefined}
              onChange={(event) => {
                setDraft({ value: event.target.value, side: "to" });
                setActivePreset(null);
              }}
            />
            <select
              aria-label="변환 후 단위"
              value={toId}
              onChange={(event) => changeUnit("to", event.target.value)}
            >
              {def.units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.label} ({unit.symbol})
                </option>
              ))}
            </select>
          </div>
        </div>

        {inputError ? (
          <p className="field-error" id="unit-input-error" role="alert">
            {inputError}
          </p>
        ) : null}

        <PresetChips
          ariaLabel="생활 프리셋"
          presets={def.presets}
          activeLabel={activePreset}
          onPick={handlePreset}
        />
        <div className="panel-actions">
          <p className="field-help">{hint}</p>
          <button type="button" className="text-button" onClick={resetValues}>
            초기화
          </button>
        </div>
      </section>

      <ResultCard
        title="변환 결과"
        testId="unit-result"
        actions={<CopyButton text={copyText} label="결과 복사" description="단위 변환 결과 복사" />}
      >
        {hasValue && converted !== null ? (
          <>
            <p className="result-value result-value-md" data-testid="unit-converted">
              {toDisplay}
              <span className="result-unit">{toUnit?.symbol}</span>
            </p>
            <p className="result-sub">
              {fromDisplay} {fromUnit?.symbol} = {toDisplay} {toUnit?.symbol}
            </p>
            {category === "area" && fromUnit?.id === "m2" ? (
              <p className="result-note">약 {pyeongSummary(parsed ?? 0)} · 입력한 ㎡를 평으로 바꾼 값이에요.</p>
            ) : null}
          </>
        ) : (
          <p className="result-hint">값을 입력하면 반대쪽 단위로 바로 바뀌어요.</p>
        )}
      </ResultCard>

      <AdSlot placement="unit" />
      <CrossToolLink toolId={TOOL.next.id} label={TOOL.next.label} />
      <ToolGuide sections={TOOL_GUIDES.unit} />
    </div>
  );
}
