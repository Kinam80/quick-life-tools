/**
 * 시크릿 가든 메시지 12시간 자동 삭제(롤링) 도우미.
 *
 * 각 메시지는 작성 시각(created_at, epoch 초) 기준으로 12시간(43,200초)이 지나면
 * 차례대로 사라집니다. 예) 13시간 전 메시지는 삭제, 2시간 전 메시지는 유지.
 * 서버(office-server-v2 `MESSAGE_TTL_SECONDS = 43200`)와 같은 기준을 씁니다.
 *
 * 가든이 열려 있는 동안 1분마다 이 함수로 화면 상태를 걸러, 새로고침 없이도
 * 시간이 지난 메시지가 차례대로 사라지게 합니다.
 */

/** 메시지 자동 삭제 기준 — 작성 시각부터 12시간(43,200초) */
export const MESSAGE_TTL_SECONDS = 12 * 60 * 60; // 43,200초
/** 같은 기준을 밀리초로 — 작성 시각(초)×1000 + MESSAGE_TTL_MS <= 지금 */
export const MESSAGE_TTL_MS = MESSAGE_TTL_SECONDS * 1000;
/** 열려 있는 동안 12시간 지난 메시지를 화면에서 걸러 내는 주기 (1분) */
export const MESSAGE_EXPIRY_CHECK_INTERVAL_MS = 60_000;

/** 작성 시각(epoch 초) 기준으로 12시간이 지났는가? */
export function isMessageExpired(
  createdAtSeconds: number,
  nowMs: number,
  ttlMs: number = MESSAGE_TTL_MS,
): boolean {
  if (!Number.isFinite(createdAtSeconds) || !Number.isFinite(nowMs)) return false;
  return createdAtSeconds * 1000 + ttlMs <= nowMs;
}

/** 지금 시각 기준으로 아직 12시간이 안 지난 메시지만 남깁니다(순서 유지). */
export function filterActiveMessages<T extends { createdAt: number }>(
  messages: readonly T[],
  nowMs: number,
  ttlMs: number = MESSAGE_TTL_MS,
): T[] {
  return messages.filter((message) => !isMessageExpired(message.createdAt, nowMs, ttlMs));
}
