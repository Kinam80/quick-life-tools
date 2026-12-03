import { RATE_CACHE_KEY, readJSON, writeJSON, type StorageLike, getStorage } from "./storage";

/**
 * 환율 데이터.
 *
 * - 무료 공개 API 2곳을 순서대로 시도합니다. (키/가입 불필요)
 * - 성공한 환율은 localStorage 에 저장하고 6시간 동안 재사용합니다.
 * - 네트워크가 없거나 두 곳 모두 실패하면 ① 마지막 캐시 → ② 내장 기본 환율 순으로
 *   내려가며, 화면에는 항상 "언제·어디서 온 환율인지"를 표시합니다.
 */

export type CurrencyCode = "USD" | "JPY" | "EUR" | "CNY";

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  nameKo: string;
  flag: string;
}

export const CURRENCIES: CurrencyMeta[] = [
  { code: "USD", symbol: "$", nameKo: "미국 달러", flag: "🇺🇸" },
  { code: "JPY", symbol: "¥", nameKo: "일본 엔", flag: "🇯🇵" },
  { code: "EUR", symbol: "€", nameKo: "유로", flag: "🇪🇺" },
  { code: "CNY", symbol: "¥", nameKo: "중국 위안", flag: "🇨🇳" },
];

export const CURRENCY_CODES = CURRENCIES.map((currency) => currency.code);

/** 1단위당 원화. (JPY는 1엔 기준) */
export type KrwPerUnit = Record<CurrencyCode, number>;

/** 최후의 기본값 — 실제 환율과 다를 수 있어 화면에 "기본값"으로 표시합니다. */
export const DEFAULT_KRW_PER_UNIT: KrwPerUnit = {
  USD: 1380,
  JPY: 9.2,
  EUR: 1500,
  CNY: 190,
};

export const RATE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const RATE_FETCH_TIMEOUT_MS = 6000;

export type RateSource = "fawazahmed0" | "open.er-api.com" | "default";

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
  {
    source: "fawazahmed0",
    url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/krw.json",
  },
  { source: "open.er-api.com", url: "https://open.er-api.com/v6/latest/KRW" },
];

function toPositiveNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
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
  const krwPerUnit = {} as KrwPerUnit;

  for (const code of CURRENCY_CODES) {
    const perKrw = toPositiveNumber(table[code.toLowerCase()]);
    if (perKrw === null) return null;
    krwPerUnit[code] = 1 / perKrw;
  }

  const date = typeof root.date === "string" ? root.date : undefined;
  return {
    krwPerUnit,
    source: "fawazahmed0",
    fetchedAt: Date.now(),
    ...(date ? { rateDate: date } : {}),
  };
}

/**
 * open.er-api.com: `{ result: "success", time_last_update_unix, rates: { USD: 0.00072, ... } }`
 */
export function parseErApiJson(payload: unknown): RateSnapshot | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  if (root.result !== undefined && root.result !== "success") return null;
  const rates = root.rates;
  if (!rates || typeof rates !== "object") return null;
  const table = rates as Record<string, unknown>;
  const krwPerUnit = {} as KrwPerUnit;

  for (const code of CURRENCY_CODES) {
    const perKrw = toPositiveNumber(table[code]);
    if (perKrw === null) return null;
    krwPerUnit[code] = 1 / perKrw;
  }

  const updated = toPositiveNumber(root.time_last_update_unix);
  return {
    krwPerUnit,
    source: "open.er-api.com",
    fetchedAt: updated ? updated * 1000 : Date.now(),
  };
}

export function isRateSnapshot(value: unknown): value is RateSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Record<string, unknown>;
  const table = snapshot.krwPerUnit as Record<string, unknown> | undefined;
  if (!table || typeof table !== "object") return false;
  if (!CURRENCY_CODES.every((code) => toPositiveNumber(table[code]) !== null)) return false;
  if (typeof snapshot.fetchedAt !== "number" || !Number.isFinite(snapshot.fetchedAt)) {
    return false;
  }
  return snapshot.source === "fawazahmed0" || snapshot.source === "open.er-api.com";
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
        provider.source === "fawazahmed0"
          ? parseFawazahmedJson(payload)
          : parseErApiJson(payload);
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
  return amount * rates[currency];
}

/** 다른 통화 금액을 달러로 환산 (관세 한도 비교용) */
export function toUsd(amount: number, currency: CurrencyCode, rates: KrwPerUnit): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const usdRate = rates.USD;
  if (!usdRate || usdRate <= 0) return 0;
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

export function customsCheck(
  amount: number,
  currency: CurrencyCode,
  rates: KrwPerUnit,
): CustomsCheck {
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
  fawazahmed0: "currency-api",
  "open.er-api.com": "open.er-api.com",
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
