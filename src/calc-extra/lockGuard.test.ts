import { describe, expect, it } from "vitest";
import {
  BLUR_INTERACTION_GRACE_MS,
  DOWNLOAD_GRACE_MS,
  PICKER_MAX_OPEN_MS,
  PICKER_NO_HIDE_MS,
  PICKER_RETURN_GRACE_MS,
  POST_PICKER_GRACE_MS,
  createLockGuard,
  isEditableElement,
  shouldLockAfterBlur,
} from "./lockGuard";

describe("시크릿 가든 자동 잠금 유예(lockGuard)", () => {
  it("평소에는 잠금을 막지 않는다", () => {
    const guard = createLockGuard();
    expect(guard.shouldSuppressLock(1_000)).toBe(false);
    expect(guard.isGuarded(1_000)).toBe(false);
  });

  it("📎 파일 선택창을 여는 동안(hidden·blur)에는 잠금을 막고, 최대 시간이 지나면 다시 막지 않는다", () => {
    const guard = createLockGuard();
    const t0 = 10_000;
    guard.beginPicker(t0);
    expect(guard.shouldSuppressLock(t0 + 100)).toBe(true);
    // 선택창을 오래 살펴봐도(폴더 이동 등) 방이 유지된다
    expect(guard.shouldSuppressLock(t0 + 60_000)).toBe(true);
    expect(guard.shouldSuppressLock(t0 + PICKER_MAX_OPEN_MS - 1)).toBe(true);
    // 안전망(120초)을 넘기면 더 이상 막지 않는다
    expect(guard.shouldSuppressLock(t0 + PICKER_MAX_OPEN_MS + 1)).toBe(false);
  });

  it("화면이 가려지지 않은 채 8초가 지나면(선택창이 열리지 않음) 유예를 스스로 푼다", () => {
    const guard = createLockGuard();
    const t0 = 20_000;
    guard.beginPicker(t0);
    // 페이지가 hidden 이 되지 않았으므로 noteVisible 만 불려도 유예가 유지되다가
    expect(guard.isPickerOpen(t0 + 1_000)).toBe(true);
    expect(guard.isPickerOpen(t0 + PICKER_NO_HIDE_MS)).toBe(false);
    expect(guard.shouldSuppressLock(t0 + PICKER_NO_HIDE_MS + 1)).toBe(false);
  });

  it("파일을 고르면(change) 선택창 유예가 풀리고, 업로드를 위한 짧은 꼬리 유예만 남는다", () => {
    const guard = createLockGuard();
    const t0 = 30_000;
    guard.beginPicker(t0);
    expect(guard.shouldSuppressLock(t0 + 500)).toBe(true);
    guard.releasePicker(t0 + 1_000, POST_PICKER_GRACE_MS);
    expect(guard.isPickerOpen(t0 + 1_000)).toBe(false);
    // 꼬리 유예 중에는 hidden/blur 를 버틴다
    expect(guard.shouldSuppressLock(t0 + 1_000 + POST_PICKER_GRACE_MS - 1)).toBe(true);
    // 꼬리 유예가 끝나면 일반 백그라운드 전환은 곧바로 잠근다
    expect(guard.shouldSuppressLock(t0 + 1_000 + POST_PICKER_GRACE_MS)).toBe(false);
  });

  it("선택창에서 돌아왔을 때 열려 있으면 복귀 유예 타이머가 필요하다고 알려주고, 취소하면 유예가 풀린다", () => {
    const guard = createLockGuard();
    const t0 = 40_000;
    guard.beginPicker(t0);
    expect(guard.noteVisible(t0 + 200)).toBe(true);
    // 복귀 유예(4초) 뒤 releasePicker(now, 0) 로 풀면 더 이상 막지 않는다
    const t1 = t0 + 200 + PICKER_RETURN_GRACE_MS;
    expect(guard.isPickerOpen(t1)).toBe(true);
    guard.releasePicker(t1, 0);
    expect(guard.shouldSuppressLock(t1 + 1)).toBe(false);
    // 이미 풀린 뒤의 noteVisible 은 타이머가 필요 없다
    expect(guard.noteVisible(t1 + 2)).toBe(false);
  });

  it("다운로드 클릭 뒤 8초 동안은 blur/숨김을 버틴다", () => {
    const guard = createLockGuard();
    const t0 = 50_000;
    guard.noteDownload(t0);
    expect(guard.shouldSuppressLock(t0 + 1)).toBe(true);
    expect(guard.shouldSuppressLock(t0 + DOWNLOAD_GRACE_MS - 1)).toBe(true);
    expect(guard.shouldSuppressLock(t0 + DOWNLOAD_GRACE_MS)).toBe(false);
  });

  it("여러 유예는 가장 긴 쪽이 남고, reset 은 모두 지운다", () => {
    const guard = createLockGuard();
    const t0 = 60_000;
    guard.beginPicker(t0);
    guard.releasePicker(t0 + 100, POST_PICKER_GRACE_MS); // ~5초 뒤까지
    guard.noteDownload(t0 + 200); // ~8초 뒤까지
    expect(guard.shouldSuppressLock(t0 + 5_500)).toBe(true);
    expect(guard.shouldSuppressLock(t0 + 8_300)).toBe(false);

    guard.beginPicker(t0 + 9_000);
    guard.reset();
    expect(guard.isGuarded(t0 + 9_001)).toBe(false);
    expect(guard.shouldSuppressLock(t0 + 9_002)).toBe(false);
  });
});

describe("window blur 자동 잠금 판단(shouldLockAfterBlur)", () => {
  const base = {
    visibilityState: "visible" as DocumentVisibilityState,
    hasFocus: false,
    editing: false,
    sinceInteractionMs: Number.POSITIVE_INFINITY,
  };

  it("화면이 가려졌으면(hidden) blur 든 아니든 잠근다", () => {
    expect(shouldLockAfterBlur({ ...base, visibilityState: "hidden" })).toBe(true);
  });

  it("문서가 아직 포커스를 갖고 있으면 가짜 blur — 잠그지 않는다", () => {
    expect(shouldLockAfterBlur({ ...base, hasFocus: true })).toBe(false);
  });

  it("입력칸에 포커스가 있으면(소프트 키보드·방 누름) 잠그지 않는다", () => {
    expect(shouldLockAfterBlur({ ...base, editing: true })).toBe(false);
  });

  it("방·버튼을 막 누른 직후(1.5초 안)의 blur 는 잠그지 않는다", () => {
    expect(shouldLockAfterBlur({ ...base, sinceInteractionMs: 0 })).toBe(false);
    expect(shouldLockAfterBlur({ ...base, sinceInteractionMs: BLUR_INTERACTION_GRACE_MS - 1 })).toBe(false);
    expect(shouldLockAfterBlur({ ...base, sinceInteractionMs: BLUR_INTERACTION_GRACE_MS })).toBe(true);
  });

  it("화면은 보이는데 포커스만 정말 다른 창으로 갔으면 잠근다", () => {
    expect(shouldLockAfterBlur(base)).toBe(true);
  });

  it("입력칸 판별", () => {
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const div = document.createElement("div");
    const editable = document.createElement("div");
    editable.contentEditable = "true";
    // jsdom 은 isContentEditable 를 직접 지원하지 않을 수 있어 속성으로 보잔다
    Object.defineProperty(editable, "isContentEditable", { configurable: true, value: true });
    expect(isEditableElement(input)).toBe(true);
    expect(isEditableElement(textarea)).toBe(true);
    expect(isEditableElement(editable)).toBe(true);
    expect(isEditableElement(div)).toBe(false);
    expect(isEditableElement(null)).toBe(false);
  });
});
