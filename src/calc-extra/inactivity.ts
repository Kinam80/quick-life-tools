/**
 * 시크릿 가든 5분 무활동 자동 잠금 도우미.
 *
 * 창을 켜 놓은 채 사용자 입력(터치·클릭·마우스 이동/다운·키 입력·스크롤 등)이
 * 5분(300,000ms) 동안 없으면 세션·메모리를 비우고 계산기 화면으로 자동 복귀합니다.
 *
 * 타이머는 백그라운드(모바일 절전 등)에서 늦게 울리거나 아예 멈춰 있을 수 있으므로
 * 판정은 항상 "지금 시각(Date.now) − 마지막 입력 시각"으로 계산합니다.
 * 그래서 화면이 다시 보일 때(visibilitychange)도 같은 함수로 확인해 5분이 지났으면
 * 즉시 계산기로 잠급니다.
 */

/** 무활동 자동 잠금까지의 시간 — 5분(300,000ms) */
export const INACTIVITY_LOCK_MS = 5 * 60 * 1000;
/** 무활동 확인 주기 — 시각(Date.now) 기준으로 판정하므로 늦게 울려도 안전합니다 */
export const INACTIVITY_TICK_MS = 1_000;

/** 사용자 입력으로 보는 이벤트들 — 터치·클릭·마우스 이동/다운·키 입력·스크롤·휠 등 */
export const ACTIVITY_EVENTS = [
  "pointerdown",
  "pointermove",
  "pointerup",
  "mousedown",
  "mousemove",
  "mouseup",
  "touchstart",
  "touchmove",
  "touchend",
  "keydown",
  "wheel",
  "scroll",
  "click",
  "input",
  "focusin",
] as const;

export type ActivityEventName = (typeof ACTIVITY_EVENTS)[number];

/** 마지막 사용자 입력으로부터 5분(기본) 이상 지났는가? */
export function isInactive(
  now: number,
  lastActivityAt: number,
  timeoutMs: number = INACTIVITY_LOCK_MS,
): boolean {
  if (!Number.isFinite(now) || !Number.isFinite(lastActivityAt)) return false;
  return now - lastActivityAt >= timeoutMs;
}

/** 다음 잠금까지 남은 시간(ms) — 이미 지났으면 0 */
export function msUntilInactive(
  now: number,
  lastActivityAt: number,
  timeoutMs: number = INACTIVITY_LOCK_MS,
): number {
  if (!Number.isFinite(now) || !Number.isFinite(lastActivityAt)) return 0;
  return Math.max(0, lastActivityAt + timeoutMs - now);
}
