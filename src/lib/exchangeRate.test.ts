import { describe, expect, it, vi } from "vitest";
import {
  convertToKrw,
  customsCheck,
  DEFAULT_KRW_PER_UNIT,
  defaultRateSnapshot,
  fetchLatestRates,
  formatRateTime,
  getRates,
  isSnapshotFresh,
  loadRateSnapshot,
  parseErApiJson,
  parseFawazahmedJson,
  rateSourceLabel,
  saveRateSnapshot,
  toUsd,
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

const RATES = { USD: 1400, JPY: 9.5, EUR: 1500, CNY: 195 };

function snapshot(overrides: Partial<RateSnapshot> = {}): RateSnapshot {
  return {
    krwPerUnit: { ...RATES },
    source: "fawazahmed0",
    fetchedAt: Date.now(),
    ...overrides,
  };
}

function jsonResponse(payload: unknown, ok = true) {
  return { ok, json: async () => payload };
}

describe("환율 데이터 파싱", () => {
  it("currency-api(KRW 기준) 응답을 1단위당 원화로 바꾼다", () => {
    const parsed = parseFawazahmedJson({
      date: "2026-12-03",
      krw: { usd: 1 / 1400, jpy: 1 / 9.5, eur: 1 / 1500, cny: 1 / 195 },
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.krwPerUnit.USD).toBeCloseTo(1400, 6);
    expect(parsed?.krwPerUnit.JPY).toBeCloseTo(9.5, 6);
    expect(parsed?.source).toBe("fawazahmed0");
    expect(parsed?.rateDate).toBe("2026-12-03");
  });

  it("open.er-api 응답을 파싱한다", () => {
    const parsed = parseErApiJson({
      result: "success",
      time_last_update_unix: 1_800_000_000,
      rates: { USD: 1 / 1400, JPY: 1 / 9.5, EUR: 1 / 1500, CNY: 1 / 195 },
    });
    expect(parsed?.krwPerUnit.USD).toBeCloseTo(1400, 6);
    expect(parsed?.source).toBe("open.er-api.com");
    expect(parsed?.fetchedAt).toBe(1_800_000_000_000);
  });

  it("형식이 깨졌거나 통화가 빠지면 null", () => {
    expect(parseFawazahmedJson(null)).toBeNull();
    expect(parseFawazahmedJson({ krw: { usd: 0 } })).toBeNull();
    expect(parseErApiJson({ result: "error", rates: {} })).toBeNull();
    expect(parseErApiJson({ result: "success", rates: { USD: 0.001 } })).toBeNull();
    expect(parseFawazahmedJson({ krw: { usd: "0.0007" } })).toBeNull();
  });
});

describe("환율 캐시", () => {
  it("저장하고 그대로 불러온다", () => {
    const storage = memoryStorage();
    saveRateSnapshot(snapshot(), storage);
    const loaded = loadRateSnapshot(storage);
    expect(loaded?.krwPerUnit.USD).toBe(1400);
    expect(loaded?.source).toBe("fawazahmed0");
  });

  it("깨진 캐시는 무시한다", () => {
    const storage = memoryStorage();
    storage.setItem("qlt:fx:cache:v1", "{broken");
    expect(loadRateSnapshot(storage)).toBeNull();
    storage.setItem("qlt:fx:cache:v1", JSON.stringify({ krwPerUnit: { USD: 1 } }));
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
    const old = snapshot({ fetchedAt: Date.now() - 24 * 60 * 60 * 1000, krwPerUnit: { ...RATES, USD: 1350 } });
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
    const fetcher = vi.fn().mockResolvedValue(
      jsonResponse({ krw: { usd: 1 / 1420, jpy: 1 / 9.6, eur: 1 / 1520, cny: 1 / 196 } }),
    );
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
        jsonResponse({
          result: "success",
          rates: { USD: 1 / 1410, JPY: 1 / 9.4, EUR: 1 / 1510, CNY: 1 / 194 },
        }),
      );
    const snapshotResult = await fetchLatestRates(fetcher);
    expect(snapshotResult?.source).toBe("open.er-api.com");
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
    expect(rateSourceLabel("default")).toBe("내장 기본 환율");
    expect(formatRateTime(base.fetchedAt)).toMatch(/^\d{2}\.\d{2} \d{2}:\d{2}$/);
  });
});

describe("환율 계산과 관세 한도", () => {
  it("원화 환산", () => {
    expect(convertToKrw(100, "USD", RATES)).toBe(140000);
    expect(convertToKrw(1000, "JPY", RATES)).toBe(9500);
    expect(convertToKrw(-5, "USD", RATES)).toBe(0);
  });

  it("달러 환산", () => {
    expect(toUsd(100, "USD", RATES)).toBeCloseTo(100, 6);
    expect(toUsd(140000, "JPY", RATES)).toBeCloseTo(950, 6);
  });

  it("미국은 $200, 그 외 통화는 $150 한도를 적용한다", () => {
    const us = customsCheck(200, "USD", RATES);
    expect(us.route).toBe("us");
    expect(us.thresholdUsd).toBe(200);
    expect(us.over).toBe(false);
    expect(us.remainingUsd).toBe(0);

    const over = customsCheck(201, "USD", RATES);
    expect(over.over).toBe(true);
    expect(over.exceededUsd).toBeCloseTo(1, 6);

    const eur = customsCheck(150, "EUR", RATES);
    expect(eur.route).toBe("other");
    expect(eur.thresholdUsd).toBe(150);
    expect(eur.over).toBe(true);
    expect(eur.usdEquivalent).toBeCloseTo(160.714, 3);
    expect(eur.exceededUsd).toBeCloseTo(10.714, 3);

    const jpy = customsCheck(22000, "JPY", RATES);
    expect(jpy.usdEquivalent).toBeCloseTo(149.286, 3);
    expect(jpy.over).toBe(false);
    expect(jpy.remainingUsd).toBeCloseTo(0.714, 3);
  });
});
