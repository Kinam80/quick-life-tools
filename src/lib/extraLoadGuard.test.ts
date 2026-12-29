import { describe, expect, it, vi } from "vitest";
import {
  EXTRA_RELOAD_FLAG,
  handleExtraLoadFailure,
  markExtraLoaded,
} from "./extraLoadGuard";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => (data.has(key) ? (data.get(key) as string) : null),
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}

describe("동적 import 실패 방어(extraLoadGuard)", () => {
  it("첫 실패는 표시를 남기고 딱 한 번 자동 새로고침한다", () => {
    const storage = fakeStorage();
    const reload = vi.fn();
    expect(handleExtraLoadFailure({ storage, reload })).toBe("reloading");
    expect(storage.getItem(EXTRA_RELOAD_FLAG)).toBe("1");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("이미 한 번 새로고침한 뒤 또 실패하면 자동 새로고침 없이 안내를 고른다(무한 루프 방지)", () => {
    const storage = fakeStorage({ [EXTRA_RELOAD_FLAG]: "1" });
    const reload = vi.fn();
    expect(handleExtraLoadFailure({ storage, reload })).toBe("notice");
    expect(reload).not.toHaveBeenCalled();
    expect(storage.getItem(EXTRA_RELOAD_FLAG)).toBe("1");
  });

  it("저장소를 쓸 수 없으면(시크릿 모드 등) 자동 새로고침하지 않고 안내만 고른다", () => {
    const reload = vi.fn();
    expect(handleExtraLoadFailure({ storage: null, reload })).toBe("notice");
    expect(reload).not.toHaveBeenCalled();
  });

  it("정상으로 불러오면 표시를 지워 다음 배포 실패 때 다시 자동 새로고침하게 한다", () => {
    const storage = fakeStorage({ [EXTRA_RELOAD_FLAG]: "1" });
    markExtraLoaded({ storage });
    expect(storage.getItem(EXTRA_RELOAD_FLAG)).toBeNull();
  });
});
