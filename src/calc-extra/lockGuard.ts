/**
 * 시크릿 가든 자동 잠금 유예 — 파일 선택창·다운로드를 여는 동안의 화면 숨김/포커스 이탈은
 * 자동 잠금(계산기 위장 복귀)에서 제외합니다.
 *
 * 왜 필요한가: 안드로이드 브라우저에서 <input type="file"> 선택창을 열면 문서가 잠깐
 * hidden 상태가 되고(창 blur), 파일을 고르고 돌아오는 순간 자동 잠금이 걸려 계산기로
 * 튕겨 나가 버렸습니다. 파일 선택창이 열린 동안과 그 직후 짧은 시간만 잠금을 미루고,
 * 그 밖의 일반 백그라운드 전환(홈 버튼·앱 전환)은 예전처럼 즉시 잠급니다.
 */

/** 파일 선택창이 열려 있다고 볼 수 있는 최대 시간(안전망) — 넘으면 다시 잠금 대상 */
export const PICKER_MAX_OPEN_MS = 120_000;
/** 📎 클릭 뒤 이 시간 안에 화면이 가려지지 않았으면 선택창이 열리지 않은 것으로 보고 유예를 풉니다 */
export const PICKER_NO_HIDE_MS = 8_000;
/** 선택창을 취소하고 돌아온 뒤(change/cancel 이벤트가 없을 때) 유예를 풀기까지의 시간 */
export const PICKER_RETURN_GRACE_MS = 4_000;
/** 파일을 고른 직후 업로드가 시작되는 동안 남겨 두는 짧은 유예 */
export const POST_PICKER_GRACE_MS = 5_000;
/** 다운로드 클릭 — 모바일에서 잠깐 blur/숨김이 생겨도 튕기지 않게 하는 유예 */
export const DOWNLOAD_GRACE_MS = 8_000;
/** 업로드 중 순간적인 가시성 깜빡임을 버티고, 진짜 숨김인지 확인하는 시간 */
export const UPLOAD_LOCK_DEFER_MS = 1_500;
/** window blur 뒤 진짜 이탈인지 확인하기까지 기다리는 시간 — 소프트 키보드·포커스 이동의 가짜 blur 를 거릅니다 */
export const BLUR_LOCK_DELAY_MS = 250;
/** 방·입력칸을 막 누른 직후의 blur 는 같은 화면 안의 전환으로 봅니다 */
export const BLUR_INTERACTION_GRACE_MS = 1_500;

export type LockGuardReason = "visibility" | "blur" | "pagehide";

/** window blur 가 들어왔을 때 자동 잠금 판단에 쓰는 값들 */
export interface BlurContext {
  visibilityState: DocumentVisibilityState;
  hasFocus: boolean;
  /** activeElement 가 입력칸(INPUT·TEXTAREA·contentEditable)인가 */
  editing: boolean;
  /** 마지막 사용자 조작(pointerdown·touchstart·focusin) 뒤 지난 시간(ms) — 없으면 Infinity */
  sinceInteractionMs: number;
}

/**
 * window blur 뒤 자동 잠금을 할지 판단합니다.
 *
 * 모바일(안드로이드 크롬·삼성 인터넷)에서는 방을 누르거나 입력칸에 포커스가 가며
 * 소프트 키보드가 올라올 때 문서는 아직 visible 인데 window blur 가 튀어 나옵니다.
 * 예전에는 이 가짜 blur 에 바로 자동 잠금(계산기로 숨기기)이 걸려, 방을 누르자마자
 * 채팅 화면이 계산기로 튕겨 나갔습니다. 그래서 blur 는 즉시 잠그지 않고:
 * - 화면이 가려졌으면(hidden) 잠금
 * - 문서가 아직 포커스를 갖고 있거나, 입력칸에 포커스가 있거나, 방금(1.5초 안) 사용자가
 *   화면을 누른 직후면 같은 화면 안의 전환으로 보고 잠그지 않음
 * - 화면은 보이는데 포커스만 정말 다른 창으로 갔으면(데스크톱 창 전환) 잠금
 */
export function shouldLockAfterBlur(ctx: BlurContext): boolean {
  if (ctx.visibilityState === "hidden") return true;
  if (ctx.hasFocus) return false;
  if (ctx.editing) return false;
  if (ctx.sinceInteractionMs < BLUR_INTERACTION_GRACE_MS) return false;
  return true;
}

/** 포커스가 입력칸(글을 칠 수 있는 곳)에 있는지 */
export function isEditableElement(element: Element | null): boolean {
  if (!element) return false;
  const tag = element.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA") return true;
  return (element as HTMLElement).isContentEditable === true;
}

export interface LockGuard {
  /** 📎 버튼 클릭 — 파일 선택창을 열기 직전에 부릅니다. */
  beginPicker(now: number): void;
  /** hidden/blur/pagehide — 자동 잠금을 미뤄야 하면 true. */
  shouldSuppressLock(now: number): boolean;
  /** 화면이 다시 보일 때(focus 포함). 파일 선택창이 아직 열려 있으면 true → 복귀 유예 타이머 필요. */
  noteVisible(now: number): boolean;
  /** 파일 선택 완료(change)·취소(cancel) — 선택창 유예를 풀고 짧은 꼬리 유예만 남깁니다. */
  releasePicker(now: number, trailMs?: number): void;
  /** 다운로드 클릭 — 짧은 유예를 겁니다. */
  noteDownload(now: number, ms?: number): void;
  isPickerOpen(now: number): boolean;
  isGuarded(now: number): boolean;
  reset(): void;
}

export function createLockGuard(): LockGuard {
  let pickerOpen = false;
  let pickerOpenedAt = 0;
  let pickerDeadline = 0;
  let pickerSawHide = false;
  let graceUntil = 0;

  const refresh = (now: number) => {
    if (!pickerOpen) return;
    if (now >= pickerDeadline) {
      pickerOpen = false;
      pickerSawHide = false;
      return;
    }
    // 화면이 가려지지 않은 채 시간이 지났다 = 선택창이 열리지 않았거나(클릭 실패)
    // 데스크톱 파일 대화상자 → 잠금을 영원히 막고 있지 않도록 유예를 풉니다.
    if (!pickerSawHide && now - pickerOpenedAt >= PICKER_NO_HIDE_MS) {
      pickerOpen = false;
    }
  };

  return {
    beginPicker(now) {
      pickerOpen = true;
      pickerOpenedAt = now;
      pickerDeadline = now + PICKER_MAX_OPEN_MS;
      pickerSawHide = false;
    },
    shouldSuppressLock(now) {
      refresh(now);
      if (pickerOpen) {
        pickerSawHide = true;
        return true;
      }
      return now < graceUntil;
    },
    noteVisible(now) {
      refresh(now);
      return pickerOpen;
    },
    releasePicker(now, trailMs = POST_PICKER_GRACE_MS) {
      pickerOpen = false;
      pickerSawHide = false;
      graceUntil = Math.max(graceUntil, now + trailMs);
    },
    noteDownload(now, ms = DOWNLOAD_GRACE_MS) {
      graceUntil = Math.max(graceUntil, now + ms);
    },
    isPickerOpen(now) {
      refresh(now);
      return pickerOpen;
    },
    isGuarded(now) {
      refresh(now);
      return pickerOpen || now < graceUntil;
    },
    reset() {
      pickerOpen = false;
      pickerSawHide = false;
      pickerOpenedAt = 0;
      pickerDeadline = 0;
      graceUntil = 0;
    },
  };
}
