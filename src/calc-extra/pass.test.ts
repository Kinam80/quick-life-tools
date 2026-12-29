import { beforeEach, describe, expect, it } from "vitest";
import {
  PASS_STORAGE_PREFIX,
  PASS_TOKEN_RE,
  formatInviteCode,
  generatePassToken,
  isInviteCodeShape,
  loadAllPassTokens,
  loadPassToken,
  normalizeInviteCode,
  passHeaderValue,
  removePassToken,
  resetMemoryPassTokens,
  savePassToken,
} from "./pass";

describe("기기 출입증 토큰", () => {
  beforeEach(() => {
    resetMemoryPassTokens();
    window.localStorage.clear();
  });

  it("무작위 토큰은 서버 규칙(32~128자 base64url)에 맞고 매번 다르다", () => {
    const first = generatePassToken();
    const second = generatePassToken();
    expect(PASS_TOKEN_RE.test(first)).toBe(true);
    expect(PASS_TOKEN_RE.test(second)).toBe(true);
    expect(first).not.toBe(second);
    expect(first.length).toBeGreaterThanOrEqual(43);
  });

  it("방별로 저장·불러오기·삭제한다", () => {
    const token = generatePassToken();
    savePassToken("기남", token);
    expect(window.localStorage.getItem(`${PASS_STORAGE_PREFIX}기남`)).toBe(token);
    expect(loadPassToken("기남")).toBe(token);
    expect(loadPassToken("다른방")).toBe("");

    removePassToken("기남");
    expect(loadPassToken("기남")).toBe("");
    expect(window.localStorage.getItem(`${PASS_STORAGE_PREFIX}기남`)).toBeNull();
  });

  it("형식이 틀린 토큰은 저장하지 않는다", () => {
    savePassToken("기남", "too-short");
    expect(loadPassToken("기남")).toBe("");
    expect(loadAllPassTokens()).toEqual({});
  });

  it("요청 헤더 값에는 이 기기의 모든 방 토큰을 중복 없이 쉼표로 잇는다", () => {
    const a = generatePassToken();
    const b = generatePassToken();
    savePassToken("방A", a);
    savePassToken("방B", b);
    savePassToken("방C", a); // 같은 토큰은 한 번만
    expect(loadAllPassTokens()).toEqual({ 방A: a, 방B: b, 방C: a });
    expect(passHeaderValue()).toBe(`${a},${b}`);
  });

  it("localStorage 에 형식이 깨진 값이 있으면 무시한다", () => {
    window.localStorage.setItem(`${PASS_STORAGE_PREFIX}방A`, "broken");
    expect(loadPassToken("방A")).toBe("");
    expect(loadAllPassTokens()).toEqual({});
  });
});

describe("1회용 초대 코드", () => {
  it("하이픈·공백·소문자를 정리해 8자리 대문자로 만든다", () => {
    expect(normalizeInviteCode("abcd-efgh")).toBe("ABCDEFGH");
    expect(normalizeInviteCode(" AB2D EF7H ")).toBe("AB2DEF7H");
    expect(normalizeInviteCode("")).toBe("");
  });

  it("8자리 모양인지 구분한다", () => {
    expect(isInviteCodeShape("abcd-efgh")).toBe(true);
    expect(isInviteCodeShape("ABC")).toBe(false);
    expect(isInviteCodeShape("ABCD-EFGH-9")).toBe(false);
  });

  it("표시용 4-4 형식으로 나눈다", () => {
    expect(formatInviteCode("abcdefgh")).toBe("ABCD-EFGH");
    expect(formatInviteCode("ABCD-EFGH")).toBe("ABCD-EFGH");
    expect(formatInviteCode("ABC")).toBe("ABC");
  });
});
