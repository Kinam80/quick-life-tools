import { useEffect, useMemo, useState } from "react";
import AdSlot from "../components/AdSlot";
import CopyButton from "../components/CopyButton";
import CrossToolLink from "../components/CrossToolLink";
import NumberField from "../components/NumberField";
import ResultCard from "../components/ResultCard";
import SegmentedControl from "../components/SegmentedControl";
import ToolGuide from "../components/ToolGuide";
import ToolHeader from "../components/ToolHeader";
import {
  applyDiscount,
  buildSettlementText,
  clampPeople,
  MAX_PEOPLE,
  MIN_PEOPLE,
  percentChange,
  percentOf,
  ROUNDING_UNITS,
  splitBill,
  type RoundingMode,
  type RoundingUnit,
} from "../lib/calc";
import { formatKRW, formatNumber, numberInputMessage, parseNumberInput } from "../lib/format";
import { pushRecentTool } from "../lib/storage";
import { usePageMeta } from "../lib/seo";
import { TOOL_GUIDES } from "../lib/toolGuides";
import { TOOL_MAP } from "../lib/tools";

const TOOL = TOOL_MAP.calc;
type Mode = "split" | "percent";

export default function CalcPage() {
  usePageMeta({ title: `${TOOL.title} · 퀵생활도구`, description: TOOL.description });

  const [mode, setMode] = useState<Mode>("split");

  // 더치페이
  const [totalInput, setTotalInput] = useState("87000");
  const [people, setPeople] = useState(4);
  const [unit, setUnit] = useState<RoundingUnit>(100);
  const [rounding, setRounding] = useState<RoundingMode>("ceil");

  // 퍼센트
  const [percentBase, setPercentBase] = useState("300000");
  const [percentValue, setPercentValue] = useState("15");
  const [discountPrice, setDiscountPrice] = useState("50000");
  const [discountPercent, setDiscountPercent] = useState("20");
  const [changeFrom, setChangeFrom] = useState("100");
  const [changeTo, setChangeTo] = useState("120");

  useEffect(() => {
    pushRecentTool("calc");
  }, []);

  const total = parseNumberInput(totalInput);
  const totalError = numberInputMessage(totalInput);
  const split = useMemo(
    () => (total === null ? null : splitBill({ total, people, unit, mode: rounding })),
    [total, people, unit, rounding],
  );

  const settlementText = split ? buildSettlementText(split) : "";

  const base = parseNumberInput(percentBase);
  const pct = parseNumberInput(percentValue);
  const ofResult = base !== null && pct !== null ? percentOf(base, pct) : null;
  const baseError = numberInputMessage(percentBase);
  const pctError = numberInputMessage(percentValue);

  const price = parseNumberInput(discountPrice);
  const discountPct = parseNumberInput(discountPercent);
  const discount = price !== null && discountPct !== null ? applyDiscount(price, discountPct) : null;
  const priceError = numberInputMessage(discountPrice);
  const discountPctError = numberInputMessage(discountPercent);

  const from = parseNumberInput(changeFrom);
  const to = parseNumberInput(changeTo);
  const change = from !== null && to !== null ? percentChange(from, to) : null;
  const fromError = numberInputMessage(changeFrom);
  const toError = numberInputMessage(changeTo);

  /** 모든 입력을 처음 상태로 되돌립니다. */
  const resetAll = () => {
    setTotalInput("87000");
    setPeople(4);
    setUnit(100);
    setRounding("ceil");
    setPercentBase("300000");
    setPercentValue("15");
    setDiscountPrice("50000");
    setDiscountPercent("20");
    setChangeFrom("100");
    setChangeTo("120");
  };

  return (
    <div className="page tool-page">
      <ToolHeader icon={TOOL.icon} title={TOOL.shortTitle} />

      <SegmentedControl
        ariaLabel="계산 종류"
        value={mode}
        onChange={setMode}
        options={[
          { value: "split", label: "더치페이 N빵", icon: "🍽️" },
          { value: "percent", label: "퍼센트 계산", icon: "％" },
        ]}
      />

      <div className="tool-toolbar">
        <p className="tool-toolbar-note">입력하는 즉시 결과가 바뀝니다.</p>
        <button type="button" className="text-button" onClick={resetAll}>
          초기화
        </button>
      </div>

      {mode === "split" ? (
        <>
          <section className="panel">
            <NumberField
              id="split-total"
              label="총 금액"
              value={totalInput}
              onChange={setTotalInput}
              placeholder="예: 87000"
              suffix={<span className="field-unit">원</span>}
              inputMode="numeric"
              error={totalError ?? undefined}
            />

            <div className="field">
              <span className="field-label">인원</span>
              <div className="stepper" role="group" aria-label="인원 선택">
                <button
                  type="button"
                  className="stepper-button"
                  onClick={() => setPeople((value) => clampPeople(value - 1))}
                  disabled={people <= MIN_PEOPLE}
                  aria-label="인원 줄이기"
                >
                  −
                </button>
                <output className="stepper-value" data-testid="people-value">
                  {people}명
                </output>
                <button
                  type="button"
                  className="stepper-button"
                  onClick={() => setPeople((value) => clampPeople(value + 1))}
                  disabled={people >= MAX_PEOPLE}
                  aria-label="인원 늘리기"
                >
                  +
                </button>
              </div>
            </div>

            <div className="field">
              <span className="field-label">반올림 단위</span>
              <SegmentedControl
                ariaLabel="반올림 단위"
                value={String(unit) as "10" | "100" | "1000"}
                onChange={(value) => setUnit(Number(value) as RoundingUnit)}
                options={ROUNDING_UNITS.map((value) => ({
                  value: String(value) as "10" | "100" | "1000",
                  label: `${value.toLocaleString("ko-KR")}원`,
                }))}
              />
            </div>

            <div className="field">
              <span className="field-label">계산 방식</span>
              <SegmentedControl
                ariaLabel="계산 방식"
                value={rounding}
                onChange={setRounding}
                options={[
                  { value: "ceil", label: "올림 (조금 더 걷기)" },
                  { value: "floor", label: "버림 (조금 남기기)" },
                ]}
              />
            </div>
          </section>

          <ResultCard
            title="1인당"
            testId="split-result"
            badge={split ? <span className="badge badge-neutral">{split.people}명 기준</span> : undefined}
            actions={<CopyButton text={settlementText} label="정산 문구 복사" description="카카오톡 정산 문구 복사" />}
          >
            {split ? (
              <>
                <p className="result-value" data-testid="per-person">
                  {formatNumber(split.perPerson)}
                  <span className="result-unit">원</span>
                </p>
                <dl className="breakdown">
                  <div>
                    <dt>나누기 전</dt>
                    <dd>{formatKRW(split.rawPerPerson)}</dd>
                  </div>
                  <div>
                    <dt>
                      {split.people}명 × {formatNumber(split.perPerson)}원
                    </dt>
                    <dd>{formatKRW(split.collected)}</dd>
                  </div>
                  <div>
                    <dt>{split.remainder >= 0 ? "남는 금액" : "더 걷히는 금액"}</dt>
                    <dd className={split.remainder < 0 ? "is-warn" : ""}>
                      {formatKRW(Math.abs(split.remainder))}
                    </dd>
                  </div>
                </dl>
                <p className="result-note">
                  {split.remainder === 0
                    ? "딱 맞아떨어져요. 그대로 보내 달라고 하면 됩니다."
                    : split.mode === "ceil"
                      ? "올림이라 조금 더 걷혀요. 남는 돈은 다음 모임이나 팁으로 쓰면 깔끔합니다."
                      : "버림이라 조금 남아요. 남는 금액은 대표가 부담하면 깔끔합니다."}
                </p>
                <pre className="copy-preview" aria-label="정산 문구 미리보기">
                  {settlementText}
                </pre>
              </>
            ) : (
              <p className="result-hint">총 금액을 입력하면 1인당 금액을 바로 계산해요.</p>
            )}
          </ResultCard>
        </>
      ) : (
        <section className="panel percent-panel">
          <div className="percent-card">
            <h2>A의 B%는?</h2>
            <div className="inline-fields">
              <NumberField
                id="percent-base"
                label="값 A"
                value={percentBase}
                onChange={setPercentBase}
                inputMode="numeric"
                suffix={<span className="field-unit">원</span>}
                error={baseError ?? undefined}
              />
              <NumberField
                id="percent-value"
                label="퍼센트 B"
                value={percentValue}
                onChange={setPercentValue}
                inputMode="decimal"
                suffix={<span className="field-unit">%</span>}
                error={pctError ?? undefined}
              />
            </div>
            <p className="inline-result" data-testid="percent-of">
              {ofResult === null ? "—" : formatKRW(ofResult)}
            </p>
          </div>

          <div className="percent-card">
            <h2>A에서 B% 할인하면?</h2>
            <div className="inline-fields">
              <NumberField
                id="discount-price"
                label="정가 A"
                value={discountPrice}
                onChange={setDiscountPrice}
                inputMode="numeric"
                suffix={<span className="field-unit">원</span>}
                error={priceError ?? undefined}
              />
              <NumberField
                id="discount-percent"
                label="할인율 B"
                value={discountPercent}
                onChange={setDiscountPercent}
                inputMode="decimal"
                suffix={<span className="field-unit">%</span>}
                error={discountPctError ?? undefined}
              />
            </div>
            <p className="inline-result" data-testid="discount-final">
              {discount === null ? "—" : formatKRW(discount.final)}
            </p>
            {discount ? (
              <p className="inline-sub">할인액 {formatKRW(discount.discount)}</p>
            ) : null}
          </div>

          <div className="percent-card">
            <h2>A가 B로 변하면?</h2>
            <div className="inline-fields">
              <NumberField
                id="change-from"
                label="변화 전 A"
                value={changeFrom}
                onChange={setChangeFrom}
                inputMode="decimal"
                error={fromError ?? undefined}
              />
              <NumberField
                id="change-to"
                label="변화 후 B"
                value={changeTo}
                onChange={setChangeTo}
                inputMode="decimal"
                error={toError ?? undefined}
              />
            </div>
            <p className="inline-result" data-testid="percent-change">
              {change === null || change.percent === null
                ? "—"
                : `${change.percent > 0 ? "+" : ""}${formatNumber(change.percent, 1)}%`}
            </p>
            <p className="inline-sub">
              {change === null || change.percent === null
                ? "0에서의 변화는 계산할 수 없어요."
                : change.direction === "increase"
                  ? "증가했어요"
                  : change.direction === "decrease"
                    ? "감소했어요"
                    : "변화 없음"}
            </p>
          </div>
        </section>
      )}

      <AdSlot placement="calc" />
      <CrossToolLink toolId={TOOL.next.id} label={TOOL.next.label} />
      <ToolGuide sections={TOOL_GUIDES.calc} />
    </div>
  );
}
