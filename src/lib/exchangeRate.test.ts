import { describe, expect, it, vi } from "vitest";
import {
  amountPresetsFor,
  convertCurrency,
  convertToKrw,
  crossRate,
  customsCheck,
  DEFAULT_KRW_PER_UNIT,
  defaultRateSnapshot,
  fetchLatestRates,
  formatAmountPlain,
  formatCurrencyAmount,
  formatRatePlain,
  formatRateTime,
  formatRateValue,
  getRates,
  isSnapshotFresh,
  loadRateSnapshot,
  parseErApiJson,
  parseFawazahmedJson,
  rateSourceLabel,
  saveRateSnapshot,
  toUsd,
  type KrwPerUnit,
  type RateSnapshot,
} from "../lib/exchangeRate";
import type { StorageLike } from "../lib/storage";

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

/** 테스트용 깔끔한 환율표 — 1단위당 원화 */
const RATES: KrwPerUnit = {
  KRW: 1,
  USD: 1400,
  JPY: 10,
  EUR: 1500,
  CNY: 200,
  GBP: 1800,
  AUD: 900,
  CAD: 1000,
  HKD: 180,
  SGD: 1100,
  TWD: 45,
  THB: 40,
  VND: 0.05,
  PHP: 25,
  CHF: 1600,
  MYR: 300,
  IDR: 0.1,
  NZD: 800,
};

function snapshot(overrides: Partial<RateSnapshot> = {}): RateSnapshot {
  return {
    krwPerUnit: { ...RATES },
    source: "open.er-api.com",
    fetchedAt: Date.now(),
    ...overrides,
  };
}

function jsonResponse(payload: unknown, ok = true) {
  return { ok, json: async () => payload };
}

/** open.er-api 응답 모양 (USD 기준) */
function erApiPayload(overrides: Record<string, number> = {}) {
  return {
    result: "success",
    time_last_update_unix: 1_800_000_000,
    rates: {
      USD: 1,
      KRW: 1400,
      JPY: 140,
      EUR: 1400 / 1500,
      CNY: 7,
      ...overrides,
    },
  };
}

describe("환율 데이터 파싱 (18개 통화)", () => {
  it("open.er-api(USD 기준) 응답을 1단위당 원화로 바꾼다", () => {
    const parsed = parseErApiJson(erApiPayload());
    expect(parsed).not.toBeNull();
    expect(parsed?.krwPerUnit.KRW).toBe(1);
    expect(parsed?.krwPerUnit.USD).toBeCloseTo(1400, 6);
    expect(parsed?.krwPerUnit.JPY).toBeCloseTo(10, 6);
    expect(parsed?.krwPerUnit.EUR).toBeCloseTo(1500, 6);
    expect(parsed?.source).toBe("open.er-api.com");
    expect(parsed?.rateDate).toBe("2027-01-15");
  });

  it("currency-api(KRW 기준) 응답도 같은 표로 바꾼다", () => {
    const parsed = parseFawazahmedJson({
      date: "2026-12-03",
      krw: { usd: 1 / 1400, jpy: 1 / 10, eur: 1 / 1500, cny: 1 / 200 },
    });
    expect(parsed?.krwPerUnit.USD).toBeCloseTo(1400, 6);
    expect(parsed?.krwPerUnit.JPY).toBeCloseTo(10, 6);
    expect(parsed?.krwPerUnit.KRW).toBe(1);
    expect(parsed?.source).toBe("fawazahmed0");
    expect(parsed?.rateDate).toBe("2026-12-03");
  });

  it("응답에 빠진 통화는 내장 기본값으로 채운다", () => {
    const parsed = parseFawazahmedJson({
      krw: { usd: 1 / 1400, jpy: 1 / 10, eur: 1 / 1500, cny: 1 / 200 },
    });
    expect(parsed?.krwPerUnit.VND).toBe(DEFAULT_KRW_PER_UNIT.VND);
    expect(parsed?.krwPerUnit.NZD).toBe(DEFAULT_KRW_PER_UNIT.NZD);
  });

  it("형식이 깨졌거나 기준 통화가 빠지면 null", () => {
    expect(parseFawazahmedJson(null)).toBeNull();
    expect(parseFawazahmedJson({ krw: { usd: 0 } })).toBeNull();
    expect(parseErApiJson({ result: "error", rates: {} })).toBeNull();
    expect(parseErApiJson({ result: "success", rates: { USD: 1 } })).toBeNull();
    expect(parseErApiJson({ result: "success", rates: { USD: 1, KRW: -1 } })).toBeNull();
    expect(parseFawazahmedJson({ krw: { usd: "0.0007" } })).toBeNull();
  });
});

describe("환율 캐시", () => {
  it("저장하고 그대로 불러온다", () => {
    const storage = memoryStorage();
    saveRateSnapshot(snapshot(), storage);
    const loaded = loadRateSnapshot(storage);
    expect(loaded?.krwPerUnit.USD).toBe(1400);
    expect(loaded?.source).toBe("open.er-api.com");
  });

  it("깨진 캐시와 예전 4개 통화 캐시는 무시한다", () => {
    const storage = memoryStorage();
    storage.setItem("qlt:fx:cache:v1", "{broken");
    expect(loadRateSnapshot(storage)).toBeNull();

    storage.setItem(
      "qlt:fx:cache:v1",
      JSON.stringify({
        krwPerUnit: { USD: 1400, JPY: 9.5, EUR: 1500, CNY: 195 },
        source: "fawazahmed0",
        fetchedAt: Date.now(),
      }),
    );
    expect(loadRateSnapshot(storage)).toBeNull();
  });

  it("6시간이 지나면 신선하지 않다고 본다", () => {
    const now = Date.now();
    expect(isSnapshotFresh(snapshot({ fetchedAt: now - 1000 }), now)).toBe(true);
    expect(isSnapshotFresh(snapshot({ fetchedAt: now - 6 * 60 * 60 * 1000 - 1 }), now)).toBe(false);
    expect(isSnapshotFresh(snapshot({ fetchedAt: now + 60_000 }), now)).toBe(true);
  });
});

describe("환율 불러오기와 오프라인 fallback", () => {
  it("신선한 캐시가 있으면 네트워크를 부르지 않는다", async () => {
    const storage = memoryStorage();
    saveRateSnapshot(snapshot(), storage);
    const fetcher = vi.fn();
    const result = await getRates({ storage, fetcher });
    expect(result.status).toBe("cache");
    expect(result.stale).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("캐시가 없고 네트워크가 실패하면 내장 기본 환율로 계산한다", async () => {
    const storage = memoryStorage();
    const fetcher = vi.fn().mockRejectedValue(new Error("offline"));
    const result = await getRates({ storage, fetcher });
    expect(result.status).toBe("default");
    expect(result.fetchFailed).toBe(true);
    expect(result.snapshot.krwPerUnit).toEqual(DEFAULT_KRW_PER_UNIT);
  });

  it("오래된 캐시라도 네트워크가 실패하면 마지막 환율을 쓴다", async () => {
    const storage = memoryStorage();
    const old = snapshot({
      fetchedAt: Date.now() - 24 * 60 * 60 * 1000,
      krwPerUnit: { ...RATES, USD: 1350 },
    });
    saveRateSnapshot(old, storage);
    const fetcher = vi.fn().mockRejectedValue(new Error("offline"));
    const result = await getRates({ storage, fetcher });
    expect(result.status).toBe("cache");
    expect(result.stale).toBe(true);
    expect(result.fetchFailed).toBe(true);
    expect(result.snapshot.krwPerUnit.USD).toBe(1350);
  });

  it("새로고침하면 최신 환율을 받아 저장한다", async () => {
    const storage = memoryStorage();
    saveRateSnapshot(snapshot(), storage);
    const fetcher = vi.fn().mockResolvedValue(jsonResponse(erApiPayload({ KRW: 1420 })));
    const result = await getRates({ storage, forceRefresh: true, fetcher });
    expect(result.status).toBe("live");
    expect(result.snapshot.krwPerUnit.USD).toBeCloseTo(1420, 6);
    expect(loadRateSnapshot(storage)?.krwPerUnit.USD).toBeCloseTo(1420, 6);
  });

  it("첫 제공처가 실패하면 두 번째 제공처를 시도한다", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, false))
      .mockResolvedValueOnce(
        jsonResponse({ krw: { usd: 1 / 1410, jpy: 1 / 9.4, eur: 1 / 1510, cny: 1 / 194 } }),
      );
    const snapshotResult = await fetchLatestRates(fetcher);
    expect(snapshotResult?.source).toBe("fawazahmed0");
    expect(snapshotResult?.krwPerUnit.USD).toBeCloseTo(1410, 6);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("모든 제공처가 실패하면 null", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("offline"));
    expect(await fetchLatestRates(fetcher)).toBeNull();
  });

  it("기본 스냅샷은 default 출처를 쓴다", () => {
    const base = defaultRateSnapshot(123);
    expect(base.source).toBe("default");
    expect(base.fetchedAt).toBe(123);
    expect(base.krwPerUnit.KRW).toBe(1);
    expect(rateSourceLabel("default")).toBe("내장 기본 환율");
    expect(formatRateTime(base.fetchedAt)).toMatch(/^\d{2}\.\d{2} \d{2}:\d{2}$/);
  });
});

describe("어떤 통화 조합이든 계산", () => {
  it("교차 환율 — USD→JPY, EUR→KRW, KRW→VND", () => {
    expect(crossRate("USD", "JPY", RATES)).toBeCloseTo(140, 6);
    expect(crossRate("EUR", "KRW", RATES)).toBeCloseTo(1500, 6);
    expect(crossRate("KRW", "VND", RATES)).toBeCloseTo(20, 6);
    expect(crossRate("VND", "KRW", RATES)).toBeCloseTo(0.05, 6);
    expect(crossRate("USD", "USD", RATES)).toBe(1);
    expect(crossRate("USD", "JPY", { ...RATES, JPY: 0 })).toBe(0);
  });

  it("금액 변환 — 외화↔외화도 그대로", () => {
    expect(convertCurrency(100, "USD", "JPY", RATES)).toBeCloseTo(14000, 6);
    expect(convertCurrency(100, "EUR", "KRW", RATES)).toBeCloseTo(150000, 6);
    expect(convertCurrency(10000, "KRW", "VND", RATES)).toBeCloseTo(200000, 6);
    expect(convertCurrency(2, "USD", "EUR", RATES)).toBeCloseTo(1.8667, 3);
    expect(convertCurrency(-5, "USD", "JPY", RATES)).toBe(0);
    expect(convertCurrency(0, "USD", "JPY", RATES)).toBe(0);
  });

  it("원화·달러 환산", () => {
    expect(convertToKrw(100, "USD", RATES)).toBe(140000);
    expect(convertToKrw(10000, "KRW", RATES)).toBe(10000);
    expect(convertToKrw(-5, "USD", RATES)).toBe(0);
    expect(toUsd(100, "USD", RATES)).toBeCloseTo(100, 6);
    expect(toUsd(140000, "JPY", RATES)).toBeCloseTo(1000, 6);
    expect(toUsd(140000, "KRW", RATES)).toBeCloseTo(100, 6);
  });
});

describe("해외직구 면세 한도", () => {
  it("미국은 $200, 그 외 통화는 $150 한도를 적용한다", () => {
    const us = customsCheck(200, "USD", RATES);
    expect(us?.route).toBe("us");
    expect(us?.thresholdUsd).toBe(200);
    expect(us?.over).toBe(false);
    expect(us?.remainingUsd).toBe(0);

    const over = customsCheck(201, "USD", RATES);
    expect(over?.over).toBe(true);
    expect(over?.exceededUsd).toBeCloseTo(1, 6);

    const eur = customsCheck(150, "EUR", RATES);
    expect(eur?.route).toBe("other");
    expect(eur?.thresholdUsd).toBe(150);
    expect(eur?.over).toBe(true);
    expect(eur?.usdEquivalent).toBeCloseTo(160.714, 3);
    expect(eur?.exceededUsd).toBeCloseTo(10.714, 3);

    const jpy = customsCheck(20000, "JPY", RATES);
    expect(jpy?.usdEquivalent).toBeCloseTo(142.857, 3);
    expect(jpy?.over).toBe(false);
    expect(jpy?.remainingUsd).toBeCloseTo(7.143, 3);
  });

  it("어떤 외화든 달러로 환산해 비교한다 (EUR·CNY·VND)", () => {
    expect(customsCheck(100, "CNY", RATES)?.usdEquivalent).toBeCloseTo(14.286, 3);
    expect(customsCheck(3_000_000, "VND", RATES)?.usdEquivalent).toBeCloseTo(107.143, 3);
    expect(customsCheck(3_000_000, "VND", RATES)?.over).toBe(false);
  });

  it("원화 결제는 면세 한도 계산 대상이 아니다", () => {
    expect(customsCheck(150000, "KRW", RATES)).toBeNull();
  });
});

describe("표시 형식", () => {
  it("환율과 금액을 읽기 좋게 표시한다", () => {
    expect(formatRateValue(1319.7018)).toBe("1,319.7");
    expect(formatRateValue(8.210141)).toBe("8.2101");
    expect(formatRateValue(0.050312)).toBe("0.050312");
    expect(formatRatePlain(1400)).toBe("1400");
    expect(formatRatePlain(8.210141)).toBe("8.2101");
    expect(formatCurrencyAmount(138000, "KRW")).toBe("138,000원");
    expect(formatCurrencyAmount(1234.5, "USD")).toBe("1,234.5 USD");
    expect(formatCurrencyAmount(16074.9, "JPY")).toBe("16,075 JPY");
    expect(formatAmountPlain(140000, "KRW")).toBe("140000");
    expect(formatAmountPlain(12.5, "USD")).toBe("12.5");
  });

  it("통화에 맞는 금액 프리셋을 준다", () => {
    expect(amountPresetsFor("USD")).toContain(100);
    expect(amountPresetsFor("KRW")[0]).toBe(10000);
    expect(amountPresetsFor("JPY")[0]).toBe(1000);
    expect(amountPresetsFor("VND")[0]).toBe(100000);
  });
});
