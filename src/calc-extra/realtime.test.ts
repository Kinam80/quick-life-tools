import { describe, expect, it } from "vitest";
import {
  PING_INTERVAL_MS,
  RECONNECT_MAX_MS,
  isTerminalCloseCode,
  mergeMessages,
  reconnectDelay,
} from "./realtime";

describe("시크릿 가든 실시간 연결 도우미(realtime)", () => {
  it("핑 간격은 25초, 재연결 대기는 1→2→4→8→10초(상한)", () => {
    expect(PING_INTERVAL_MS).toBe(25_000);
    expect([0, 1, 2, 3, 4, 5, 9].map(reconnectDelay)).toEqual([
      1_000, 2_000, 4_000, 8_000, 10_000, 10_000, RECONNECT_MAX_MS,
    ]);
  });

  it("다시 연결해도 소용없는 종료 코드(4004·4403·4404)만 종료로 본다", () => {
    expect(isTerminalCloseCode(4004)).toBe(true);
    expect(isTerminalCloseCode(4403)).toBe(true);
    expect(isTerminalCloseCode(4404)).toBe(true);
    expect(isTerminalCloseCode(1006)).toBe(false);
    expect(isTerminalCloseCode(1000)).toBe(false);
    expect(isTerminalCloseCode(undefined)).toBe(false);
  });

  it("다시 받아온 메시지를 id 기준으로 중복 없이 시간순으로 합친다", () => {
    const previous = [
      { id: "a", createdAt: 100, readBy: [] },
      { id: "c", createdAt: 300, readBy: [] },
    ];
    const incoming = [
      { id: "a", createdAt: 100, readBy: ["other"] },
      { id: "b", createdAt: 200, readBy: ["other"] },
      { id: "c", createdAt: 300, readBy: [] },
      { id: "d", createdAt: 400, readBy: [] },
    ];
    const merged = mergeMessages(previous, incoming);
    expect(merged.map((m) => m.id)).toEqual(["a", "b", "c", "d"]);
    // 이미 있던 메시지는 다시 받아온 최신 상태(읽음)로 갱신된다
    expect(merged[0].readBy).toEqual(["other"]);
  });

  it("같은 시각이면 기존 순서를 유지한다", () => {
    const previous = [
      { id: "x", createdAt: 100 },
      { id: "y", createdAt: 100 },
    ];
    const incoming = [
      { id: "y", createdAt: 100 },
      { id: "x", createdAt: 100 },
    ];
    expect(mergeMessages(previous, incoming).map((m) => m.id)).toEqual(["x", "y"]);
    expect(mergeMessages([], incoming).map((m) => m.id)).toEqual(["y", "x"]);
  });
});
