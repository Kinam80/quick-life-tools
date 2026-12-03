import { describe, expect, it } from "vitest";
import {
  isFavorite,
  loadFavorites,
  loadRecentTools,
  parseFavorites,
  parseRecentTools,
  pushRecentTool,
  readJSON,
  RECENT_TOOLS_KEY,
  toggleFavorite,
  writeJSON,
  type StorageLike,
} from "../lib/storage";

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

describe("localStorage 안전 래퍼", () => {
  it("없는 키/깨진 JSON 은 fallback", () => {
    const storage = memoryStorage();
    expect(readJSON("none", "fallback", storage)).toBe("fallback");
    storage.setItem("bad", "{not json");
    expect(readJSON("bad", 42, storage)).toBe(42);
    expect(readJSON("bad", 42, null)).toBe(42);
  });

  it("저장 실패(사생활 모드 등)를 조용히 넘긴다", () => {
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
      removeItem: () => undefined,
    };
    expect(writeJSON("key", { a: 1 }, storage)).toBe(false);
  });
});

describe("최근 사용 도구", () => {
  it("최신이 앞에 오고 최대 3개만 남는다", () => {
    const storage = memoryStorage();
    expect(pushRecentTool("currency", storage)).toEqual(["currency"]);
    expect(pushRecentTool("unit", storage)).toEqual(["unit", "currency"]);
    expect(pushRecentTool("calc", storage)).toEqual(["calc", "unit", "currency"]);
    expect(pushRecentTool("random", storage)).toEqual(["random", "calc", "unit"]);
    expect(loadRecentTools(storage)).toEqual(["random", "calc", "unit"]);
  });

  it("같은 도구를 다시 쓰면 앞으로 올라간다", () => {
    const storage = memoryStorage();
    pushRecentTool("currency", storage);
    pushRecentTool("unit", storage);
    pushRecentTool("currency", storage);
    expect(loadRecentTools(storage)).toEqual(["currency", "unit"]);
  });

  it("알 수 없는 값과 중복은 걸러 낸다", () => {
    expect(parseRecentTools(["unit", "hack", "unit", 5, null, "calc"])).toEqual(["unit", "calc"]);
    expect(parseRecentTools("nope")).toEqual([]);
  });

  it("저장된 목록이 깨져 있어도 빈 배열", () => {
    const storage = memoryStorage();
    storage.setItem(RECENT_TOOLS_KEY, JSON.stringify({ not: "array" }));
    expect(loadRecentTools(storage)).toEqual([]);
  });
});

describe("이름 즐겨찾기", () => {
  it("추가/해제가 저장되고 용도별로 나뉜다", () => {
    const storage = memoryStorage();
    const added = toggleFavorite("game", "달빛전사", storage);
    expect(added.saved).toBe(true);
    expect(added.favorites.game).toEqual(["달빛전사"]);

    toggleFavorite("group", "달빛크루", storage);
    expect(loadFavorites(storage).group).toEqual(["달빛크루"]);

    const removed = toggleFavorite("game", "달빛전사", storage);
    expect(removed.saved).toBe(false);
    expect(removed.favorites.game).toBeUndefined();
    expect(isFavorite(removed.favorites, "group", "달빛크루")).toBe(true);
  });

  it("깨진 즐겨찾기 데이터를 정리한다", () => {
    expect(parseFavorites(null)).toEqual({});
    expect(parseFavorites([])).toEqual({});
    expect(parseFavorites({ game: ["a", "a", "", 3], group: "nope" })).toEqual({ game: ["a"] });
  });

  it("저장소가 없으면 메모리에서만 동작하고 예외가 없다", () => {
    const result = toggleFavorite("brand", "달빛랩", null);
    expect(result.saved).toBe(true);
    expect(loadFavorites(null)).toEqual({});
  });
});
