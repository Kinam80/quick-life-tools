import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COUNTER_SESSION_KEY,
  LOCAL_STATS_KEY,
  VISIT_COUNTER_NAMESPACE,
  clearStats,
  counterEnabled,
  emptyStats,
  hitVisitOncePerSession,
  loadStats,
  parseCounterResponse,
  parseLocalStats,
  readVisitCount,
  recordOpen,
  recordRoute,
  topRoute,
} from "./visits";
import type { StorageLike } from "./storage";

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
    removeItem: (key) => {
      delete data[key];
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("이 브라우저 이용 기록", () => {
  it("처음에는 0회이고, 열 때마다 횟수와 마지막 방문이 갱신된다", () => {
    const storage = memoryStorage();
    expect(loadStats("2026-12-05T00:00:00.000Z", storage).opens).toBe(0);

    const first = recordOpen(new Date("2026-12-05T10:00:00.000Z"), storage);
    expect(first.opens).toBe(1);
    expect(first.firstSeen).toBe("2026-12-05T10:00:00.000Z");

    const second = recordOpen(new Date("2026-12-05T11:30:00.000Z"), storage);
    expect(second.opens).toBe(2);
    expect(second.firstSeen).toBe("2026-12-05T10:00:00.000Z");
    expect(second.lastSeen).toBe("2026-12-05T11:30:00.000Z");

    expect(JSON.parse(storage.data[LOCAL_STATS_KEY] ?? "{}")).toMatchObject({ opens: 2 });
  });

  it("화면별 조회를 따로 세고 가장 많이 연 화면을 찾는다", () => {
    const storage = memoryStorage();
    recordOpen(new Date("2026-12-05T10:00:00.000Z"), storage);
    recordRoute("/currency", new Date("2026-12-05T10:00:01.000Z"), storage);
    recordRoute("/unit", new Date("2026-12-05T10:00:02.000Z"), storage);
    recordRoute("/currency", new Date("2026-12-05T10:00:03.000Z"), storage);

    const stats = loadStats("2026-12-05T10:00:04.000Z", storage);
    expect(stats.routes).toEqual({ "/currency": 2, "/unit": 1 });
    expect(topRoute(stats)).toEqual({ route: "/currency", count: 2 });
  });

  it("깨진 저장값은 기본값으로 되돌리고, 기록을 지울 수 있다", () => {
    const storage = memoryStorage({ [LOCAL_STATS_KEY]: "{not json" });
    expect(loadStats("2026-12-05T00:00:00.000Z", storage)).toEqual(
      emptyStats("2026-12-05T00:00:00.000Z"),
    );

    const parsed = parseLocalStats(
      { opens: "3", firstSeen: "nope", routes: { "/calc": 2, bad: 5, "/x": -1 } },
      "2026-12-05T00:00:00.000Z",
    );
    expect(parsed.opens).toBe(0);
    expect(parsed.firstSeen).toBe("2026-12-05T00:00:00.000Z");
    expect(parsed.routes).toEqual({ "/calc": 2 });

    recordOpen(new Date("2026-12-05T10:00:00.000Z"), storage);
    clearStats(storage);
    expect(storage.data[LOCAL_STATS_KEY]).toBeUndefined();
  });
});

describe("누적 방문 카운터", () => {
  it("off/빈 값이면 호출하지 않는다", () => {
    expect(counterEnabled(VISIT_COUNTER_NAMESPACE)).toBe(true);
    expect(counterEnabled("off")).toBe(false);
    expect(counterEnabled("  ")).toBe(false);
  });

  it("응답에서 숫자만 꺼내고, 이상한 값은 null", () => {
    expect(parseCounterResponse({ value: 42 })).toBe(42);
    expect(parseCounterResponse({ value: 3.9 })).toBe(3);
    expect(parseCounterResponse({ value: "42" })).toBeNull();
    expect(parseCounterResponse({ value: -1 })).toBeNull();
    expect(parseCounterResponse(null)).toBeNull();
    expect(parseCounterResponse({})).toBeNull();
  });

  it("성공하면 현재 누적 수를 읽는다", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ value: 7 }) });
    vi.stubGlobal("fetch", fetchMock);

    await expect(readVisitCount("qlt-test")).resolves.toBe(7);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://abacus.jasoncameron.dev/get/qlt-test/visits",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("서버 오류·네트워크 실패에는 null (숫자를 지어내지 않음)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }));
    await expect(readVisitCount("qlt-test")).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("blocked")));
    await expect(readVisitCount("qlt-test")).resolves.toBeNull();
  });

  it("브라우저 세션당 한 번만 방문을 센다", async () => {
    const session = memoryStorage();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ value: 9 }) });
    vi.stubGlobal("fetch", fetchMock);

    await expect(hitVisitOncePerSession("qlt-test", session)).resolves.toBe(9);
    expect(session.data[COUNTER_SESSION_KEY]).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 같은 세션에서 다시 호출하면 서버를 부르지 않는다.
    await expect(hitVisitOncePerSession("qlt-test", session)).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("카운터가 꺼져 있으면 fetch 를 부르지 않는다", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(hitVisitOncePerSession("off")).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
