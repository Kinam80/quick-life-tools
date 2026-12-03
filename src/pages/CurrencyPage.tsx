import { useCallback, useEffect, useMemo, useState } from "react";
import AdSlot from "../components/AdSlot";
import CopyButton from "../components/CopyButton";
import CrossToolLink from "../components/CrossToolLink";
import NumberField from "../components/NumberField";
import PresetChips from "../components/PresetChips";
import ResultCard from "../components/ResultCard";
import SegmentedControl from "../components/SegmentedControl";
import ToolHeader from "../components/ToolHeader";
import {
  CURRENCIES,
  customsCheck,
  defaultRateSnapshot,
  formatRateTime,
  getRates,
  rateSourceLabel,
  type CurrencyCode,
  type RatesResult,
} from "../lib/exchangeRate";
import { formatKRW, formatNumber, formatSmart, parseNumberInput } from "../lib/format";
import { pushRecentTool } from "../lib/storage";
import { usePageMeta } from "../lib/seo";
import { TOOL_MAP } from "../lib/tools";
import type { Preset } from "../lib/units";

const TOOL = TOOL_MAP.currency;
const AMOUNT_PRESETS: Preset[] = [10, 50, 100, 200, 500].map((value) => ({
  label: String(value),
  unitId: "amount",
  value,
}));

export default function CurrencyPage() {
  usePageMeta({ title: `${TOOL.title} · 퀵생활도구`, description: TOOL.description });

  const [amountInput, setAmountInput] = useState("100");
  const [currency, setCurrency] = useState<CurrencyCode>("USD");
  const [rates, setRates] = useState<RatesResult>(() => ({
    snapshot: defaultRateSnapshot(),
    status: "default",
    stale: true,
    fetchFailed: false,
  }));
  const [loading, setLoading] = useState(true);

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
  const snapshot = rates.snapshot;
  const rate = snapshot.krwPerUnit[currency];
  const krw = numericAmount * rate;
  const customs = useMemo(
    () => customsCheck(numericAmount, currency, snapshot.krwPerUnit),
    [numericAmount, currency, snapshot],
  );
  const hasAmount = amount !== null && amount > 0;

  const sourceText = `${rateSourceLabel(snapshot.source)} · ${formatRateTime(snapshot.fetchedAt)} 기준`;
  const statusText =
    rates.status === "live"
      ? "방금 받은 환율"
      : rates.status === "cache"
        ? rates.fetchFailed
          ? "최신 환율을 못 받아 저장된 환율로 계산했어요"
          : rates.stale
            ? "저장된 환율 (6시간 지남)"
            : "저장된 환율"
        : "기본값 — 실제 환율과 다를 수 있어요";

  const copyText = hasAmount
    ? `${formatNumber(numericAmount, 2)} ${currency} = ${formatKRW(krw)}\n1 ${currency} = ${formatSmart(rate, 2)}원 (${sourceText})`
    : "";

  return (
    <div className="page tool-page">
      <ToolHeader icon={TOOL.icon} title={TOOL.shortTitle} />

      <section className="panel">
        <SegmentedControl
          ariaLabel="통화 선택"
          value={currency}
          onChange={setCurrency}
          columns={4}
          options={CURRENCIES.map((item) => ({
            value: item.code,
            label: item.code,
            icon: item.flag,
          }))}
        />

        <NumberField
          id="currency-amount"
          label="바꿀 금액"
          value={amountInput}
          onChange={setAmountInput}
          placeholder="예: 100"
          suffix={<span className="field-unit">{currency}</span>}
          autoFocus
        />

        <PresetChips
          ariaLabel="금액 빠른 선택"
          presets={AMOUNT_PRESETS}
          activeLabel={hasAmount && Number(amountInput) === numericAmount ? String(numericAmount) : null}
          onPick={(preset) => setAmountInput(String(preset.value))}
        />

        <div className="rate-line">
          <span>
            {CURRENCIES.find((item) => item.code === currency)?.nameKo} 1단위 ={" "}
            <strong>{formatSmart(rate, 2)}원</strong>
          </span>
          <button
            type="button"
            className="refresh-button"
            onClick={() => void load(true)}
            disabled={loading}
          >
            {loading ? "불러오는 중…" : "환율 새로고침"}
          </button>
        </div>
        <p className={`rate-meta ${rates.status === "default" ? "is-warn" : ""}`}>
          {statusText} · {sourceText}
        </p>
      </section>

      <ResultCard
        title="원화로 바꾸면"
        testId="currency-result"
        badge={
          hasAmount ? (
            <span className={`badge ${customs.over ? "badge-warn" : "badge-ok"}`} data-testid="customs-badge">
              {customs.over ? "면세 한도 초과" : "면세 한도 내"}
            </span>
          ) : undefined
        }
        actions={<CopyButton text={copyText} label="결과 복사" description="환율 계산 결과 복사" />}
      >
        {hasAmount ? (
          <>
            <p className="result-caption">
              {formatNumber(numericAmount, 2)} {currency}
            </p>
            <p className="result-value" data-testid="currency-krw">
              {formatNumber(Math.round(krw))}
              <span className="result-unit">원</span>
            </p>
            <p className="result-sub">
              약 ${formatNumber(customs.usdEquivalent, 2)} · {customs.route === "us" ? "미국 목록통관" : "일반·기타 국가"}{" "}
              면세 한도 ${customs.thresholdUsd}
            </p>
            <div className={`limit-box ${customs.over ? "is-over" : ""}`}>
              {customs.over ? (
                <p>
                  한도를 <strong>${formatNumber(customs.exceededUsd, 2)}</strong> 넘었어요. 관세·부가세가
                  붙을 수 있습니다.
                </p>
              ) : (
                <p>
                  한도까지 <strong>${formatNumber(customs.remainingUsd, 2)}</strong> 남았어요. 이 금액까지는
                  목록통관 면세 범위입니다.
                </p>
              )}
              <p className="result-note">
                실제 관세는 품목·배송비·판매자 신고가에 따라 달라요. 참고용으로만 봐 주세요.
              </p>
            </div>
          </>
        ) : (
          <p className="result-hint">금액을 입력하면 원화와 면세 한도를 바로 계산해요.</p>
        )}
      </ResultCard>

      <AdSlot placement="currency" />
      <CrossToolLink toolId={TOOL.next.id} label={TOOL.next.label} />
    </div>
  );
}
