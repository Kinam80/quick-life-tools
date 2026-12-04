import { RATE_CACHE_KEY, readJSON, writeJSON, type StorageLike, getStorage } from "./storage";

/**
 * 환율 데이터.
 *
 * - 무료 공개 API 2곳을 순서대로 시도합니다. (키/가입 불필요)
 * - 성공한 환율은 localStorage 에 저장하고 6시간 동안 재사용합니다.
 * - 네트워크가 없거나 두 곳 모두 실패하면 ① 마지막 캐시 → ② 내장 기본 환율 순으로
 *   내려가며, 화면에는 항상 "언제·어디서 온 환율인지"를 표시합니다.
 * - 통화는 18종을 다루고, 어떤 통화든 서로 바꿀 수 있도록 "1단위당 원화" 표를 기준으로
 *   교차 환율을 계산합니다. (예: USD → JPY = USD의 원화값 ÷ JPY의 원화값)
 */

export type CurrencyCode =
  | "KRW"
  | "USD"
  | "JPY"
  | "EUR"
  | "CNY"
  | "GBP"
  | "AUD"
  | "CAD"
  | "HKD"
  | "SGD"
  | "TWD"
  | "THB"
  | "VND"
  | "PHP"
  | "CHF"
  | "MYR"
  | "IDR"
  | "NZD";

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  nameKo: string;
  flag: string;
  /** 금액 표시에 쓰는 소수 자릿수 */
  decimals: number;
}

export const CURRENCIES: CurrencyMeta[] = [
  { code: "KRW", symbol: "₩", nameKo: "대한민국 원", flag: "🇰🇷", decimals: 0 },
  { code: "USD", symbol: "$", nameKo: "미국 달러", flag: "🇺🇸", decimals: 2 },
  { code: "JPY", symbol: "¥", nameKo: "일본 엔", flag: "🇯🇵", decimals: 0 },
  { code: "EUR", symbol: "€", nameKo: "유로", flag: "🇪🇺", decimals: 2 },
  { code: "CNY", symbol: "¥", nameKo: "중국 위안", flag: "🇨🇳", decimals: 2 },
  { code: "GBP", symbol: "£", nameKo: "영국 파운드", flag: "🇬🇧", decimals: 2 },
  { code: "AUD", symbol: "A$", nameKo: "호주 달러", flag: "🇦🇺", decimals: 2 },
  { code: "CAD", symbol: "C$", nameKo: "캐나다 달러", flag: "🇨🇦", decimals: 2 },
  { code: "HKD", symbol: "HK$", nameKo: "홍콩 달러", flag: "🇭🇰", decimals: 2 },
  { code: "SGD", symbol: "S$", nameKo: "싱가포르 달러", flag: "🇸🇬", decimals: 2 },
  { code: "TWD", symbol: "NT$", nameKo: "대만 달러", flag: "🇹🇼", decimals: 0 },
  { code: "THB", symbol: "฿", nameKo: "태국 바트", flag: "🇹🇭", decimals: 2 },
  { code: "VND", symbol: "₫", nameKo: "베트남 동", flag: "🇻🇳", decimals: 0 },
  { code: "PHP", symbol: "₱", nameKo: "필리핀 페소", flag: "🇵🇭", decimals: 2 },
  { code: "CHF", symbol: "CHF", nameKo: "스위스 프랑", flag: "🇨🇭", decimals: 2 },
  { code: "MYR", symbol: "RM", nameKo: "말레이시아 링깃", flag: "🇲🇾", decimals: 2 },
  { code: "IDR", symbol: "Rp", nameKo: "인도네시아 루피아", flag: "🇮🇩", decimals: 0 },
  { code: "NZD", symbol: "NZ$", nameKo: "뉴질랜드 달러", flag: "🇳🇿", decimals: 2 },
];

export const CURRENCY_CODES: CurrencyCode[] = CURRENCIES.map((currency) => currency.code);

export const CURRENCY_MAP: Record<CurrencyCode, CurrencyMeta> = CURRENCIES.reduce(
  (acc, currency) => {
    acc[currency.code] = currency;
    return acc;
  },
  {} as Record<CurrencyCode, CurrencyMeta>,
);

export function currencyMeta(code: CurrencyCode): CurrencyMeta {
  return CURRENCY_MAP[code];
}

export function isCurrencyCode(value: string): value is CurrencyCode {
  return Object.prototype.hasOwnProperty.call(CURRENCY_MAP, value);
}

/** 1단위당 원화. (JPY는 1엔 기준, VND는 1동 기준) */
export type KrwPerUnit = Record<CurrencyCode, number>;

/** 최후의 기본값 — 실제 환율과 다를 수 있어 화면에 "기본값"으로 표시합니다. */
export const DEFAULT_KRW_PER_UNIT: KrwPerUnit = {
  KRW: 1,
  USD: 1320,
  JPY: 8.21,
  EUR: 1428,
  CNY: 197.8,
  GBP: 1712,
  AUD: 874,
  CAD: 925,
  HKD: 168.5,
  SGD: 1020,
  TWD: 40.07,
  THB: 39,
  VND: 0.0503,
  PHP: 20.58,
  CHF: 1551,
  MYR: 316.6,
  IDR: 0.0716,
  NZD: 711.8,
};

export const RATE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const RATE_FETCH_TIMEOUT_MS = 6000;

export type RateSource = "open.er-api.com" | "fawazahmed0" | "default";

export interface RateSnapshot {
  krwPerUnit: KrwPerUnit;
  source: RateSource;
  /** epoch ms */
  fetchedAt: number;
  /** 제공처가 알려 준 기준일 (YYYY-MM-DD) */
  rateDate?: string;
}

export interface RatesResult {
  snapshot: RateSnapshot;
  /** live: 방금 받은 환율, cache: 저장된 환율 재사용, default: 내장 기본값 */
  status: "live" | "cache" | "default";
  /** 캐시가 6시간을 넘겼는지 */
  stale: boolean;
  /** 이번 시도에서 네트워크/파싱 실패가 있었는지 */
  fetchFailed: boolean;
}

export const RATE_PROVIDERS: { source: Exclude<RateSource, "default">; url: string }[] = [
  { source: "open.er-api.com", url: "https://open.er-api.com/v6/latest/USD" },
  {
    source: "fawazahmed0",
    url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/krw.json",
  },
];

function toPositiveNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

/** 응답이 진짜 환율표인지 확인하는 최소 통화 — 하나라도 없으면 깨진 응답으로 봅니다. */
const CORE_FOR_PARSE: CurrencyCode[] = ["USD", "JPY", "EUR", "CNY"];

/**
 * open.er-api.com: `{ result: "success", time_last_update_unix, rates: { USD: 1, KRW: 1319.7, ... } }`
 * rates[통화] = 1달러당 그 통화의 양 → 1단위당 원화 = rates.KRW ÷ rates[통화]
 */
export function parseErApiJson(payload: unknown): RateSnapshot | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  if (root.result !== undefined && root.result !== "success") return null;
  const rates = root.rates;
  if (!rates || typeof rates !== "object") return null;
  const table = rates as Record<string, unknown>;
  const krwPerUsd = toPositiveNumber(table.KRW);
  const usdPerUsd = toPositiveNumber(table.USD);
  if (krwPerUsd === null || usdPerUsd === null) return null;
  if (CORE_FOR_PARSE.some((code) => toPositiveNumber(table[code]) === null)) return null;

  const krwPerUnit = {} as KrwPerUnit;
  for (const code of CURRENCY_CODES) {
    if (code === "KRW") {
      krwPerUnit.KRW = 1;
      continue;
    }
    const perUsd = toPositiveNumber(table[code]);
    krwPerUnit[code] = perUsd === null ? DEFAULT_KRW_PER_UNIT[code] : krwPerUsd / perUsd;
  }

  const updated = toPositiveNumber(root.time_last_update_unix);
  return {
    krwPerUnit,
    source: "open.er-api.com",
    fetchedAt: Date.now(),
    ...(updated ? { rateDate: new Date(updated * 1000).toISOString().slice(0, 10) } : {}),
  };
}

/**
 * fawazahmed0 currency-api: `{ date, krw: { usd: 0.00072, jpy: 0.108, ... } }`
 * (1원 = 0.00072달러 → 1달러 = 1/0.00072원)
 */
export function parseFawazahmedJson(payload: unknown): RateSnapshot | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  const krw = root.krw;
  if (!krw || typeof krw !== "object") return null;
  const table = krw as Record<string, unknown>;
  if (CORE_FOR_PARSE.some((code) => toPositiveNumber(table[code.toLowerCase()]) === null)) {
    return null;
  }

  const krwPerUnit = {} as KrwPerUnit;
  krwPerUnit.KRW = 1;
  for (const code of CURRENCY_CODES) {
    if (code === "KRW") continue;
    const perKrw = toPositiveNumber(table[code.toLowerCase()]);
    krwPerUnit[code] = perKrw === null ? DEFAULT_KRW_PER_UNIT[code] : 1 / perKrw;
  }

  const date = typeof root.date === "string" ? root.date : undefined;
  return {
    krwPerUnit,
    source: "fawazahmed0",
    fetchedAt: Date.now(),
    ...(date ? { rateDate: date } : {}),
  };
}

/** 화면 계산에 꼭 필요한 통화들 — 하나라도 없으면 깨진 캐시로 봅니다. */
const REQUIRED_FOR_SNAPSHOT: CurrencyCode[] = ["KRW", "USD", "JPY", "EUR", "CNY"];

export function isRateSnapshot(value: unknown): value is RateSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Record<string, unknown>;
  const table = snapshot.krwPerUnit as Record<string, unknown> | undefined;
  if (!table || typeof table !== "object") return false;
  if (!REQUIRED_FOR_SNAPSHOT.every((code) => toPositiveNumber(table[code]) !== null)) {
    return false;
  }
  if (typeof snapshot.fetchedAt !== "number" || !Number.isFinite(snapshot.fetchedAt)) {
    return false;
  }
  return (
    snapshot.source === "fawazahmed0" ||
    snapshot.source === "open.er-api.com" ||
    snapshot.source === "default"
  );
}

export function saveRateSnapshot(
  snapshot: RateSnapshot,
  storage: StorageLike | null = getStorage(),
): void {
  writeJSON(RATE_CACHE_KEY, snapshot, storage);
}

export function loadRateSnapshot(
  storage: StorageLike | null = getStorage(),
): RateSnapshot | null {
  const raw = readJSON<unknown>(RATE_CACHE_KEY, null, storage);
  return isRateSnapshot(raw) ? raw : null;
}

export function isSnapshotFresh(snapshot: RateSnapshot, now: number = Date.now()): boolean {
  if (snapshot.fetchedAt > now) return true; // 기기 시계가 뒤로 간 경우도 신선하게 취급
  return now - snapshot.fetchedAt < RATE_CACHE_TTL_MS;
}

export function defaultRateSnapshot(now: number = Date.now()): RateSnapshot {
  return {
    krwPerUnit: { ...DEFAULT_KRW_PER_UNIT },
    source: "default",
    fetchedAt: now,
  };
}

type Fetcher = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

async function fetchWithTimeout(url: string, fetcher: Fetcher, timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fetcher(url),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("rate fetch timeout")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** 무료 제공처를 순서대로 시도하고, 첫 성공 스냅샷을 돌려줍니다. */
export async function fetchLatestRates(
  fetcher: Fetcher = (url) => fetch(url),
  timeoutMs: number = RATE_FETCH_TIMEOUT_MS,
): Promise<RateSnapshot | null> {
  for (const provider of RATE_PROVIDERS) {
    try {
      const response = await fetchWithTimeout(provider.url, fetcher, timeoutMs);
      if (!response.ok) continue;
      const payload = await response.json();
      const snapshot =
        provider.source === "open.er-api.com"
          ? parseErApiJson(payload)
          : parseFawazahmedJson(payload);
      if (snapshot) return { ...snapshot, fetchedAt: Date.now() };
    } catch {
      // 다음 제공처로
    }
  }
  return null;
}

export interface GetRatesOptions {
  storage?: StorageLike | null;
  now?: number;
  fetcher?: Fetcher;
  timeoutMs?: number;
  forceRefresh?: boolean;
  allowNetwork?: boolean;
}

/**
 * 화면에서 쓰는 단일 진입점.
 * 신선한 캐시 → 네트워크 → (실패 시) 오래된 캐시 → 내장 기본값.
 */
export async function getRates(options: GetRatesOptions = {}): Promise<RatesResult> {
  const storage = options.storage === undefined ? getStorage() : options.storage;
  const now = options.now ?? Date.now();
  const cached = loadRateSnapshot(storage);

  if (cached && !options.forceRefresh && isSnapshotFresh(cached, now)) {
    return { snapshot: cached, status: "cache", stale: false, fetchFailed: false };
  }

  if (options.allowNetwork !== false) {
    const fetched = await fetchLatestRates(options.fetcher, options.timeoutMs);
    if (fetched) {
      saveRateSnapshot(fetched, storage);
      return { snapshot: fetched, status: "live", stale: false, fetchFailed: false };
    }
  }

  if (cached) {
    return {
      snapshot: cached,
      status: "cache",
      stale: !isSnapshotFresh(cached, now),
      fetchFailed: true,
    };
  }

  return { snapshot: defaultRateSnapshot(now), status: "default", stale: true, fetchFailed: true };
}

/* ------------------------------------------------------------------ *
 * 계산
 * ------------------------------------------------------------------ */

export function convertToKrw(amount: number, currency: CurrencyCode, rates: KrwPerUnit): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const rate = rates[currency];
  return Number.isFinite(rate) && rate > 0 ? amount * rate : 0;
}

/** 1단위 `from` 이 몇 단위 `to` 인지 (교차 환율) */
export function crossRate(from: CurrencyCode, to: CurrencyCode, rates: KrwPerUnit): number {
  const fromRate = rates[from];
  const toRate = rates[to];
  if (!Number.isFinite(fromRate) || fromRate <= 0) return 0;
  if (!Number.isFinite(toRate) || toRate <= 0) return 0;
  return fromRate / toRate;
}

/** 어떤 통화든 다른 통화로 (KRW ↔ 외화, 외화 ↔ 외화 모두) */
export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rates: KrwPerUnit,
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return amount * crossRate(from, to, rates);
}

/** 다른 통화 금액을 달러로 환산 (관세 한도 비교용) */
export function toUsd(amount: number, currency: CurrencyCode, rates: KrwPerUnit): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const usdRate = rates.USD;
  if (!Number.isFinite(usdRate) || usdRate <= 0) return 0;
  return (amount * rates[currency]) / usdRate;
}

export type CustomsRoute = "us" | "other";

export interface CustomsCheck {
  route: CustomsRoute;
  /** 목록통관 $200 / 일반·기타 $150 */
  thresholdUsd: number;
  usdEquivalent: number;
  /** 한도 초과 여부 */
  over: boolean;
  /** 한도까지 남은 금액(달러). 초과 시 0 */
  remainingUsd: number;
  /** 초과한 금액(달러). 미만 시 0 */
  exceededUsd: number;
}

export const CUSTOMS_THRESHOLDS = { us: 200, other: 150 } as const;

/**
 * 해외직구 면세 한도 확인. 결제한 통화(외화) 기준으로 달러 환산해 비교합니다.
 * 원화(KRW) 결제는 해외직구가 아니므로 null.
 */
export function customsCheck(
  amount: number,
  currency: CurrencyCode,
  rates: KrwPerUnit,
): CustomsCheck | null {
  if (currency === "KRW") return null;
  const route: CustomsRoute = currency === "USD" ? "us" : "other";
  const thresholdUsd = CUSTOMS_THRESHOLDS[route];
  const usdEquivalent = toUsd(amount, currency, rates);
  const over = usdEquivalent > thresholdUsd;
  return {
    route,
    thresholdUsd,
    usdEquivalent,
    over,
    remainingUsd: over ? 0 : Math.max(0, thresholdUsd - usdEquivalent),
    exceededUsd: over ? usdEquivalent - thresholdUsd : 0,
  };
}

const SOURCE_LABEL: Record<RateSource, string> = {
  "open.er-api.com": "open.er-api.com",
  fawazahmed0: "currency-api",
  default: "내장 기본 환율",
};

export function rateSourceLabel(source: RateSource): string {
  return SOURCE_LABEL[source];
}

/** "12.03 21:05 기준" */
export function formatRateTime(fetchedAt: number): string {
  const date = new Date(fetchedAt);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${month}.${day} ${hours}:${minutes}`;
}

/* ------------------------------------------------------------------ *
 * 표시
 * ------------------------------------------------------------------ */

function rateDecimals(value: number): number {
  if (!(value > 0)) return 2;
  if (value >= 1000) return 2;
  if (value >= 1) return 4;
  if (value >= 0.01) return 6;
  return 8;
}

/** 입력칸에 넣는 환율 문자열 — 쉼표 없이, 의미 있는 자릿수만. */
export function formatRatePlain(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  const decimals = rateDecimals(value);
  const fixed = value.toFixed(decimals);
  return fixed.includes(".") ? fixed.replace(/0+$/, "").replace(/\.$/, "") : fixed;
}

/** 화면에 보여 주는 환율 — "1,319.7" */
export function formatRateValue(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "-";
  return value.toLocaleString("ko-KR", { maximumFractionDigits: rateDecimals(value) });
}

/** 통화별 금액 표시 — "138,000원", "1,234.56 USD" */
export function formatCurrencyAmount(value: number, code: CurrencyCode): string {
  if (!Number.isFinite(value)) return "-";
  const meta = CURRENCY_MAP[code];
  const text = value.toLocaleString("ko-KR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: meta.decimals,
  });
  return code === "KRW" ? `${text}원` : `${text} ${code}`;
}

/** 금액 입력칸에 되돌려 넣을 때 쓰는 숫자 문자열 — 쉼표·기호 없이. */
export function formatAmountPlain(value: number, code: CurrencyCode): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  const meta = CURRENCY_MAP[code];
  const fixed = value.toFixed(meta.decimals);
  return fixed.includes(".") ? fixed.replace(/0+$/, "").replace(/\.$/, "") : fixed;
}

/** 통화에 맞는 금액 빠른 선택 값 */
export function amountPresetsFor(code: CurrencyCode): number[] {
  if (code === "KRW") return [10000, 50000, 100000, 300000, 500000];
  if (code === "JPY") return [1000, 5000, 10000, 30000, 50000];
  if (code === "VND" || code === "IDR") return [100000, 500000, 1000000, 2000000, 5000000];
  return [10, 50, 100, 200, 500];
}
