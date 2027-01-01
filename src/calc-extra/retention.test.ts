import { describe, expect, it } from "vitest";
import {
  MESSAGE_EXPIRY_CHECK_INTERVAL_MS,
  MESSAGE_TTL_MS,
  MESSAGE_TTL_SECONDS,
  filterActiveMessages,
  isMessageExpired,
} from "./retention";

describe("시크릿 가든 메시지 12시간 자동 삭제 도우미(retention)", () => {
  const nowMs = Date.UTC(2027, 0, 1, 3, 0, 0);
  const nowSec = Math.floor(nowMs / 1000);

  it("기준은 12시간(43,200초)이고 화면 확인 주기는 1분이다", () => {
    expect(MESSAGE_TTL_SECONDS).toBe(43_200);
    expect(MESSAGE_TTL_MS).toBe(43_200_000);
    expect(MESSAGE_EXPIRY_CHECK_INTERVAL_MS).toBe(60_000);
  });

  it("13시간 전 메시지는 만료, 2시간 전 메시지는 유지된다", () => {
    expect(isMessageExpired(nowSec - 13 * 3600, nowMs)).toBe(true);
    expect(isMessageExpired(nowSec - 2 * 3600, nowMs)).toBe(false);
  });

  it("정확히 12시간이 되는 순간 만료되고, 11시간 59분 59초는 아직 유지된다", () => {
    expect(isMessageExpired(nowSec - 43_200, nowMs)).toBe(true); // 꼭 12시간
    expect(isMessageExpired(nowSec - 43_199, nowMs)).toBe(false); // 11시간 59분 59초
    expect(isMessageExpired(nowSec - 43_201, nowMs)).toBe(true); // 12시간 1초
  });

  it("작성 시각이 12시간 넘은 메시지만 차례로 걸러 내고 순서는 그대로 둔다", () => {
    const messages = [
      { id: "oldest", createdAt: nowSec - 13 * 3600 },
      { id: "old", createdAt: nowSec - 43_201 },
      { id: "edge", createdAt: nowSec - 43_200 },
      { id: "recent", createdAt: nowSec - 2 * 3600 },
      { id: "new", createdAt: nowSec - 10 },
    ];
    expect(filterActiveMessages(messages, nowMs).map((m) => m.id)).toEqual(["recent", "new"]);
    expect(isMessageExpired(nowSec - 43_200, nowMs)).toBe(true);
  });

  it("하루(24시간) 아무 메시지도 없으면 모두 사라진다", () => {
    const messages = [
      { id: "a", createdAt: nowSec - 20 * 3600 },
      { id: "b", createdAt: nowSec - 13 * 3600 },
    ];
    expect(filterActiveMessages(messages, nowMs)).toEqual([]);
  });

  it("시각이 NaN 이면 지우지 않는다", () => {
    expect(isMessageExpired(Number.NaN, nowMs)).toBe(false);
    expect(isMessageExpired(nowSec, Number.NaN)).toBe(false);
  });
});
