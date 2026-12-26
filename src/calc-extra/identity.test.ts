import { beforeEach, describe, expect, it } from "vitest";
import {
  autoNicknameFor,
  DEVICE_ID_STORAGE_KEY,
  effectiveNickname,
  getDeviceId,
  isGenericNickname,
  loadMineOverrides,
  loadSavedNickname,
  NICKNAME_STORAGE_KEY,
  resetMemoryDeviceId,
  saveMineOverrides,
  saveNickname,
  senderCode,
  senderColor,
  senderLabel,
} from "./identity";

describe("시크릿 가든 기기 식별자 · 별칭", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetMemoryDeviceId();
  });

  it("처음 한 번 만든 기기 식별자를 저장해 두고 다음에도 같은 값을 돌려준다", () => {
    const first = getDeviceId();
    expect(first).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(window.localStorage.getItem(DEVICE_ID_STORAGE_KEY)).toBe(first);
    expect(getDeviceId()).toBe(first); // 재입장·재방문에도 같은 기기 식별자
  });

  it("저장된 값이 서버 client_id 규칙에 맞지 않으면 새로 만든다", () => {
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, "bad id!");
    const id = getDeviceId();
    expect(id).not.toBe("bad id!");
    expect(id).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });

  it("기기 별칭은 식별자 꼬리 4글자로 늘 같다", () => {
    expect(senderCode("11111111-2222-3333-4444-5555aaaa7777")).toBe("7777");
    expect(autoNicknameFor("11111111-2222-3333-4444-5555aaaa7777")).toBe("게스트 7777");
  });

  it("별칭을 비우거나 예전 기본값 '게스트'면 기기 별칭을 쓴다", () => {
    const id = "device-1234-abcd";
    expect(effectiveNickname("", id)).toBe(autoNicknameFor(id));
    expect(effectiveNickname("   ", id)).toBe(autoNicknameFor(id));
    expect(effectiveNickname("게스트", id)).toBe(autoNicknameFor(id));
    expect(effectiveNickname(" 기남아빠 ", id)).toBe("기남아빠");
  });

  it("예전에 저장된 기본값 '게스트'는 사용자가 고른 별칭으로 치지 않고 지운다", () => {
    window.localStorage.setItem(NICKNAME_STORAGE_KEY, "게스트");
    expect(loadSavedNickname()).toBe("");
    expect(window.localStorage.getItem(NICKNAME_STORAGE_KEY)).toBeNull();
    saveNickname("게스트");
    expect(window.localStorage.getItem(NICKNAME_STORAGE_KEY)).toBeNull();
    saveNickname("기남아빠");
    expect(loadSavedNickname()).toBe("기남아빠");
  });

  it("옛 '게스트' 메시지는 보낸 사람마다 다른 꼬리표 이름이 된다", () => {
    const first = senderLabel("게스트", "11111111-aaaa-1111-aaaa-1111aaaa1111");
    const second = senderLabel("게스트", "22222222-bbbb-2222-bbbb-2222bbbb2222");
    expect(first).toBe("게스트 · 1111");
    expect(second).toBe("게스트 · 2222");
    expect(first).not.toBe(second);
    expect(senderLabel("", "client-9999zzzz")).toBe("게스트 · ZZZZ");
    expect(senderLabel("익명", "client-9999zzzz")).toBe("익명 · ZZZZ");
    expect(senderLabel("기남아빠", "client-9999zzzz")).toBe("기남아빠");
    expect(isGenericNickname("게스트")).toBe(true);
    expect(isGenericNickname("")).toBe(true);
    expect(isGenericNickname("게스트 1111")).toBe(false);
    expect(isGenericNickname("기남아빠")).toBe(false);
  });

  it("보낸 사람 색은 식별자마다 늘 같고 서로 다르다", () => {
    expect(senderColor("device-aaaa")).toBe(senderColor("device-aaaa"));
    expect(senderColor("device-aaaa")).not.toBe(senderColor("device-bbbb"));
    expect(senderColor("device-aaaa")).toMatch(/^hsl\(\d+ 62% 68%\)$/);
  });

  it("내 글로 표시한 메시지 id 는 방별로 저장하고 다시 불러온다", () => {
    saveMineOverrides("유미", ["m1", "m2"]);
    expect(loadMineOverrides("유미")).toEqual(["m1", "m2"]);
    expect(loadMineOverrides("다른방")).toEqual([]);
    saveMineOverrides("유미", []);
    expect(loadMineOverrides("유미")).toEqual([]);
  });
});
