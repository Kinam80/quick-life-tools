/**
 * `3000+++` 덮개 화면(동적 import)이 배포 직후 404 로 실패할 때의 방어.
 *
 * 예전 탭이 열어 둔 상태에서 새 배포가 나가면, 그 탭이 기억하는 청크 파일 이름이 사라져
 * `import("../calc-extra/Overlay")` 가 실패합니다. 예전에는 조용히 삼켜서 아무 반응이 없었습니다.
 *
 * - 첫 실패: sessionStorage 표시를 남기고 **한 번만** 자동 새로고침(무한 루프 방지)
 * - 두 번째 실패(새로고침 뒤에도 실패 — 네트워크 문제 등): 자동 새로고침하지 않고
 *   사용자에게 "새 버전이 반영돼 새로고침이 필요해요" 안내 + 새로고침 버튼을 띄웁니다.
 */

export const EXTRA_RELOAD_FLAG = "calc-extra:reload-once";

type FlagStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface ExtraLoadEnv {
  storage: FlagStorage | null;
  reload: () => void;
}

function defaultEnv(): ExtraLoadEnv {
  let storage: FlagStorage | null = null;
  try {
    storage = window.sessionStorage;
  } catch {
    storage = null;
  }
  return { storage, reload: () => window.location.reload() };
}

/** 덮개 화면을 정상으로 불러왔을 때 — 다음 배포 실패에서 다시 한 번 자동 새로고침하게 표시를 지웁니다. */
export function markExtraLoaded(env: Partial<ExtraLoadEnv> = {}): void {
  const resolved = { ...defaultEnv(), ...env };
  try {
    resolved.storage?.removeItem(EXTRA_RELOAD_FLAG);
  } catch {
    /* 저장소를 못 쓰면 표시할 것도 없다 */
  }
}

/**
 * 동적 import 실패 처리. 자동 새로고침을 시작했으면 "reloading", 이미 한 번 새로고침했거나
 * 표시를 남길 수 없으면 "notice"(안내+새로고침 버튼 표시)를 돌려줍니다.
 */
export function handleExtraLoadFailure(env: Partial<ExtraLoadEnv> = {}): "reloading" | "notice" {
  const resolved = { ...defaultEnv(), ...env };
  let alreadyReloaded = false;
  try {
    alreadyReloaded = resolved.storage?.getItem(EXTRA_RELOAD_FLAG) === "1";
  } catch {
    alreadyReloaded = true;
  }
  if (alreadyReloaded) return "notice";
  try {
    if (!resolved.storage) return "notice";
    resolved.storage.setItem(EXTRA_RELOAD_FLAG, "1");
  } catch {
    // 저장소에 못 쓰면 새로고침 뒤에도 구분할 수 없어 무한 루프가 되므로 안내만 보여 준다
    return "notice";
  }
  resolved.reload();
  return "reloading";
}
