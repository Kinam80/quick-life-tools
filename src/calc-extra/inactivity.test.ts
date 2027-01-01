import { describe, expect, it } from "vitest";
import {
  ACTIVITY_EVENTS,
  INACTIVITY_LOCK_MS,
  INACTIVITY_TICK_MS,
  isInactive,
  msUntilInactive,
} from "./inactivity";

describe("시크릿 가든 5분 무활동 자동 잠금 도우미(inactivity)", () => {
  it("잠금 기준은 5분(300,000ms)이고 확인 주기는 1초다", () => {
    expect(INACTIVITY_LOCK_MS).toBe(300_000);
    expect(INACTIVITY_TICK_MS).toBe(1_000);
  });

  it("마지막 입력에서 5분이 지나야 잠긴다(4분 59초는 아직 아님)", () => {
    const last = 1_800_000_000_000;
    expect(isInactive(last, last)).toBe(false);
    expect(isInactive(last + 299_999, last)).toBe(false);
    expect(isInactive(last + 300_000, last)).toBe(true);
    expect(isInactive(last + 300_001, last)).toBe(true);
    expect(isInactive(last + 3_600_000, last)).toBe(true);
  });

  it("다음 잠금까지 남은 시간을 계산한다(이미 지났으면 0)", () => {
    const last = 1_800_000_000_000;
    expect(msUntilInactive(last, last)).toBe(300_000);
    expect(msUntilInactive(last + 120_000, last)).toBe(180_000);
    expect(msUntilInactive(last + 300_000, last)).toBe(0);
    expect(msUntilInactive(last + 999_999, last)).toBe(0);
  });

  it("입력으로 보는 이벤트에 터치·클릭·마우스 이동/다운·키 입력·스크롤이 모두 들어 있다", () => {
    for (const name of [
      "touchstart",
      "touchmove",
      "pointerdown",
      "mousedown",
      "mousemove",
      "keydown",
      "wheel",
      "scroll",
      "click",
    ]) {
      expect(ACTIVITY_EVENTS).toContain(name);
    }
  });

  it("시각이 이상한 값(NaN)이면 잠그지 않는다", () => {
    expect(isInactive(Number.NaN, 0)).toBe(false);
    expect(isInactive(0, Number.NaN)).toBe(false);
  });
});
