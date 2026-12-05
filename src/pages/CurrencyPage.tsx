import { useCallback, useEffect, useMemo, useState } from "react";
import AdSlot from "../components/AdSlot";
import CopyButton from "../components/CopyButton";
import CrossToolLink from "../components/CrossToolLink";
import NumberField from "../components/NumberField";
import PresetChips from "../components/PresetChips";
import ResultCard from "../components/ResultCard";
import ToolGuide from "../components/ToolGuide";
import ToolHeader from "../components/ToolHeader";
import {
  amountPresetsFor,
  convertCurrency,
  crossRate,
  CURRENCIES,
  currencyMeta,
  customsCheck,
  defaultRateSnapshot,
  formatAmountPlain,
  formatCurrencyAmount,
  formatRatePlain,
  formatRateTime,
  formatRateValue,
  getRates,
  rateSourceLabel,
  type CurrencyCode,
  type KrwPerUnit,
  type RatesResult,
} from "../lib/exchangeRate";
import { formatNumber, numberInputMessage, parseNumberInput } from "../lib/format";
import { pushRecentTool } from "../lib/storage";
import { usePageMeta } from "../lib/seo";
import { TOOL_GUIDES } from "../lib/toolGuides";
import { TOOL_MAP } from "../lib/tools";
import type { Preset } from "../lib/units";

const TOOL = TOOL_MAP.currency;

/** 자주 쓰는 통화 조합 — 한 번에 방향까지 바꿉니다. */
const QUICK_PAIRS: { from: CurrencyCode; to: CurrencyCode }[] = [
  { from: "USD", to: "KRW" },
  { from: "JPY", to: "KRW" },
  { from: "EUR", to: "KRW" },
  { from: "CNY", to: "KRW" },
  { from: "KRW", to: "JPY" },
  { from: "KRW", to: "USD" },
];

type Side = "from" | "to";

export default function CurrencyPage() {
  usePageMeta({ title: `${TOOL.title} · 퀵생활도구`, description: TOOL.description });

  const [amountInput, setAmountInput] = useState("100");
  const [from, setFrom] = useState<CurrencyCode>("USD");
  const [to, setTo] = useState<CurrencyCode>("KRW");
  const [rates, setRates] = useState<RatesResult>(() => ({
    snapshot: defaultRateSnapshot(),
    status: "default",
    stale: true,
    fetchFailed: false,
  }));
  const [loading, setLoading] = useState(true);
  /** null 이면 실시간 환율, 문자열이면 사용자가 직접 입력한 환율 */
  const [rateDraft, setRateDraft] = useState<string | null>(null);

  const load = useCallback(async (forceRefresh: boolean) => {
    setLoading(true);
    try {
      const result = await getRates({ forceRefresh });
      setRates(result);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    pushRecentTool("currency");
    void load(false);
  }, [load]);

  const amount = parseNumberInput(amountInput);
  const numericAmount = amount !== null && amount > 0 ? amount : 0;
  const hasAmount = numericAmount > 0;
  const amountError = numberInputMessage(amountInput);

  const snapshot = rates.snapshot;
  const fromMeta = currencyMeta(from);
  const toMeta = currencyMeta(to);

  const liveRate = crossRate(from, to, snapshot.krwPerUnit);
  const manualParsed = rateDraft === null ? null : parseNumberInput(rateDraft);
  const manualRate = manualParsed !== null && manualParsed > 0 ? manualParsed : null;
  const isManual = manualRate !== null;
  const rate = manualRate ?? liveRate;

  /**
   * 직접 입력한 환율을 그대로 쓰기 위해, 기준 통화(`to`)의 원화값은 두고
   * `from`의 원화값만 다시 맞춥니다. 이러면 교차 환율과 관세 계산이 같은 값을 씁니다.
   */
  const effectiveRates: KrwPerUnit = useMemo(() => {
    if (manualRate === null) return snapshot.krwPerUnit;
    const anchor = snapshot.krwPerUnit[to];
    if (!(anchor > 0)) return snapshot.krwPerUnit;
    return { ...snapshot.krwPerUnit, [from]: manualRate * anchor };
  }, [manualRate, snapshot, from, to]);

  const converted = convertCurrency(numericAmount, from, to, effectiveRates);
  const krwEquivalent = convertCurrency(numericAmount, from, "KRW", effectiveRates);
  const customs = useMemo(
    () => customsCheck(numericAmount, from, effectiveRates),
    [numericAmount, from, effectiveRates],
  );

  const sourceText = `${rateSourceLabel(snapshot.source)} · ${formatRateTime(snapshot.fetchedAt)} 기준`;
  const statusText = isManual
    ? `직접 입력한 환율 · 실시간 1 ${from} = ${formatRateValue(liveRate)} ${to}`
    : rates.status === "live"
      ? "방금 받은 환율"
      : rates.status === "cache"
        ? rates.fetchFailed
          ? "최신 환율을 못 받아 저장된 환율로 계산했어요"
          : rates.stale
            ? "저장된 환율 (6시간 지남)"
            : "저장된 환율"
        : "기본값 — 실제 환율과 다를 수 있어요";

  const presets: Preset[] = amountPresetsFor(from).map((value) => ({
    label: value.toLocaleString("ko-KR"),
    unitId: from,
    value,
  }));
  const activePreset = hasAmount
    ? (presets.find((preset) => preset.value === numericAmount)?.label ?? null)
    : null;

  const changeCurrency = (side: Side, next: CurrencyCode) => {
    if (side === "from") {
      if (next === to) setTo(from);
      setFrom(next);
    } else {
      if (next === from) setFrom(to);
      setTo(next);
    }
    setRateDraft(null);
  };

  const pickPair = (pair: { from: CurrencyCode; to: CurrencyCode }) => {
    setFrom(pair.from);
    setTo(pair.to);
    setRateDraft(null);
  };

  const swap = () => {
    const nextAmount = hasAmount ? formatAmountPlain(converted, to) : amountInput;
    const nextRateDraft = isManual ? formatRatePlain(1 / rate) : null;
    setFrom(to);
    setTo(from);
    setAmountInput(nextAmount);
    setRateDraft(nextRateDraft);
  };

  const rateInputValue = rateDraft ?? formatRatePlain(liveRate);
  const rateError =
    rateDraft === null ? null : numberInputMessage(rateDraft, { positive: true });
  const rateEmpty = rateDraft !== null && rateDraft.trim() === "";

  const copyText = hasAmount
    ? `${formatNumber(numericAmount, fromMeta.decimals)} ${fromMeta.code} = ${formatCurrencyAmount(converted, to)}\n1 ${from} = ${formatRateValue(rate)} ${to} · ${statusText} (${sourceText})`
    : "";

  return (
    <div className="page tool-page">
      <ToolHeader icon={TOOL.icon} title={TOOL.shortTitle} />

      <section className="panel">
        <div className="unit-row">
          <div className="unit-box">
            <label htmlFor="currency-from">보내는 통화</label>
            <select
              id="currency-from"
              className="currency-select"
              value={from}
              onChange={(event) => changeCurrency("from", event.target.value as CurrencyCode)}
            >
              {CURRENCIES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.flag} {item.code}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="swap-button" aria-label="통화 바꾸기" onClick={swap}>
            ⇅
          </button>
          <div className="unit-box">
            <label htmlFor="currency-to">받는 통화</label>
            <select
              id="currency-to"
              className="currency-select"
              value={to}
              onChange={(event) => changeCurrency("to", event.target.value as CurrencyCode)}
            >
              {CURRENCIES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.flag} {item.code}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="pair-caption" data-testid="currency-pair-names">
          {fromMeta.nameKo} → {toMeta.nameKo}
        </p>

        <div className="chip-row" role="group" aria-label="자주 쓰는 통화 조합">
          {QUICK_PAIRS.map((pair) => {
            const active = pair.from === from && pair.to === to;
            return (
              <button
                key={`${pair.from}-${pair.to}`}
                type="button"
                className={`chip ${active ? "is-active" : ""}`.trim()}
                aria-pressed={active}
                onClick={() => pickPair(pair)}
              >
                {currencyMeta(pair.from).flag} {pair.from}→{pair.to}
              </button>
            );
          })}
        </div>

        <NumberField
          id="currency-amount"
          label="바꿀 금액"
          value={amountInput}
          onChange={setAmountInput}
          placeholder="예: 100"
          suffix={
            <span className="field-unit" data-testid="currency-amount-unit">
              {from}
            </span>
          }
          autoFocus
          error={amountError ?? undefined}
        />

        <PresetChips
          ariaLabel="금액 빠른 선택"
          presets={presets}
          activeLabel={activePreset}
          onPick={(preset) => setAmountInput(String(preset.value))}
        />

        <div className="rate-editor">
          <div className="rate-equation">
            <span className="rate-pair">1 {from} =</span>
            <input
              className="rate-input"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label="환율 직접 입력"
              value={rateInputValue}
              aria-invalid={rateError ? true : undefined}
              aria-describedby={rateError || rateEmpty ? "rate-input-note" : undefined}
              onChange={(event) => setRateDraft(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
            />
            <span className="rate-pair">{to}</span>
            {isManual ? <span className="badge badge-neutral">직접 입력</span> : null}
          </div>

          <div className="rate-actions">
            {rateDraft !== null ? (
              <button type="button" className="refresh-button" onClick={() => setRateDraft(null)}>
                실시간 환율로 되돌리기
              </button>
            ) : (
              <button
                type="button"
                className="refresh-button"
                onClick={() => void load(true)}
                disabled={loading}
              >
                {loading ? "불러오는 중…" : "환율 새로고침"}
              </button>
            )}
          </div>

          {rateError ? (
            <p className="field-error" id="rate-input-note" role="alert">
              {rateError} 지금은 실시간 환율로 계산하고 있어요.
            </p>
          ) : rateEmpty ? (
            <p className="field-help" id="rate-input-note">
              환율 칸이 비어 있어 실시간 환율로 계산하고 있어요.
            </p>
          ) : null}

          <p className={`rate-meta ${rates.status === "default" && !isManual ? "is-warn" : ""}`}>
            {statusText} · {sourceText}
          </p>
          <p className="field-help">
            환율 칸을 직접 고쳐 쓸 수 있어요. 카드사·환전소 환율을 넣으면 그 값으로 계산합니다.
          </p>
        </div>
      </section>

      <ResultCard
        title={`${fromMeta.nameKo} → ${toMeta.nameKo}`}
        testId="currency-result"
        badge={
          customs ? (
            <span
              className={`badge ${customs.over ? "badge-warn" : "badge-ok"}`}
              data-testid="customs-badge"
            >
              {customs.over ? "면세 한도 초과" : "면세 한도 내"}
            </span>
          ) : undefined
        }
        actions={<CopyButton text={copyText} label="결과 복사" description="환율 계산 결과 복사" />}
      >
        {hasAmount ? (
          <>
            <p className="result-caption">
              {formatNumber(numericAmount, fromMeta.decimals)} {from}
            </p>
            <p className="result-value" data-testid="currency-converted">
              {formatNumber(converted, toMeta.decimals)}
              <span className="result-unit">{to === "KRW" ? "원" : to}</span>
            </p>
            <p className="result-sub">
              1 {from} = {formatRateValue(rate)} {to}
              {isManual ? " · 직접 입력한 환율" : ""}
            </p>
            {to !== "KRW" && from !== "KRW" ? (
              <p className="result-sub" data-testid="currency-krw-equivalent">
                원화로는 약 {formatCurrencyAmount(krwEquivalent, "KRW")}
              </p>
            ) : null}
            {customs ? (
              <div className={`limit-box ${customs.over ? "is-over" : ""}`}>
                <p>
                  약 ${formatNumber(customs.usdEquivalent, 2)} ·{" "}
                  {customs.route === "us" ? "미국 목록통관" : "일반·기타 국가"} 면세 한도 $
                  {customs.thresholdUsd}
                </p>
                <p>
                  {customs.over ? (
                    <>
                      한도를 <strong>${formatNumber(customs.exceededUsd, 2)}</strong> 넘었어요.
                      {" "}관세·부가세가 붙을 수 있습니다.
                    </>
                  ) : (
                    <>
                      한도까지 <strong>${formatNumber(customs.remainingUsd, 2)}</strong> 남았어요. 이
                      금액까지는 목록통관 면세 범위입니다.
                    </>
                  )}
                </p>
                <p className="result-note">
                  실제 관세는 품목·배송비·판매자 신고가에 따라 달라요. 참고용으로만 봐 주세요.
                </p>
              </div>
            ) : (
              <p className="result-note">원화 결제는 해외직구 면세 한도 계산 대상이 아니에요.</p>
            )}
          </>
        ) : (
          <p className="result-hint">금액을 입력하면 바뀐 금액과 면세 한도를 바로 계산해요.</p>
        )}
      </ResultCard>

      <AdSlot placement="currency" />
      <CrossToolLink toolId={TOOL.next.id} label={TOOL.next.label} />
      <ToolGuide sections={TOOL_GUIDES.currency} />
    </div>
  );
}
