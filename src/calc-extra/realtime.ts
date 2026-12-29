/**
 * 시크릿 가든 실시간 연결(WebSocket) 유지 도우미.
 *
 * - Cloudflare Tunnel 은 유휴 WebSocket 을 ~100초 뒤에 끊습니다. 그래서 열려 있는 동안
 *   25초마다 "ping" 을 보내 연결을 살아 있게 유지합니다(서버는 {"type":"pong"} 로 응답).
 * - 그래도 예기치 않게 끊기면 1→2→4→8→최대 10초 지수 백오프로 다시 연결하고,
 *   다시 연결되면 그사이 놓친 메시지를 다시 받아와 합칩니다.
 */

/** 연결 유지 핑 간격 — Cloudflare 유휴 한도(~100초)보다 넉넉히 짧게 */
export const PING_INTERVAL_MS = 25_000;
/** 다시 연결 첫 대기(ms) */
export const RECONNECT_BASE_MS = 1_000;
/** 다시 연결 대기 상한(ms) */
export const RECONNECT_MAX_MS = 10_000;
/**
 * 다시 연결해도 소용없는 종료 코드
 * - 4403: 인증 실패(비밀번호 해시 불일치)
 * - 4404: 방이 없음(폭파·만료)
 * - 4004: 방 폭파 후 서버가 연결을 닫음
 */
export const TERMINAL_CLOSE_CODES: readonly number[] = [4004, 4403, 4404];

/** 다시 연결 중일 때 보여 주는 차분한 안내 */
export const RECONNECT_NOTE = "연결이 잠깐 끊겨 다시 연결 중이에요…";
/** 다시 연결할 수 없을 때(방이 사라졌거나 인증이 풀렸을 때) 안내 */
export const DISCONNECTED_NOTE =
  "실시간 연결이 끊겼어요. 새 메시지는 다시 입장하면 볼 수 있어요.";

/** n번째(0부터) 재연결 대기 시간 — 1s, 2s, 4s, 8s, 10s(상한) */
export function reconnectDelay(attempt: number): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  return Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** safeAttempt);
}

/** 다시 연결해도 소용없는 종료 코드인가? */
export function isTerminalCloseCode(code: number | null | undefined): boolean {
  return typeof code === "number" && TERMINAL_CLOSE_CODES.includes(code);
}

/**
 * 기존 메시지와 다시 받아온 메시지를 id 기준으로 합칩니다.
 * - 같은 id 는 한 번만(다시 받아온 쪽을 최신 상태로 사용 — 읽음 상태가 더 최신)
 * - 시간순(createdAt 오름차순)으로 정렬, 같은 시각이면 기존 순서를 유지
 */
export function mergeMessages<T extends { id: string; createdAt: number }>(
  previous: readonly T[],
  incoming: readonly T[],
): T[] {
  const incomingById = new Map(incoming.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const item of previous) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(incomingById.get(item.id) ?? item);
  }
  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
  }
  return merged.sort((a, b) => a.createdAt - b.createdAt);
}
