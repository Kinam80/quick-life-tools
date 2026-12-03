import { describe, expect, it } from "vitest";
import { buildStatsText, countText, statRows } from "../lib/textCount";

describe("글자 수·바이트 세기", () => {
  it("빈 문자열은 전부 0", () => {
    const stats = countText("");
    expect(stats.charsWithSpaces).toBe(0);
    expect(stats.charsWithoutSpaces).toBe(0);
    expect(stats.words).toBe(0);
    expect(stats.lines).toBe(0);
    expect(stats.paragraphs).toBe(0);
    expect(stats.utf8Bytes).toBe(0);
    expect(stats.eucKrBytes).toBe(0);
  });

  it("한글 글자 수와 바이트를 센다", () => {
    const stats = countText("안녕하세요");
    expect(stats.charsWithSpaces).toBe(5);
    expect(stats.charsWithoutSpaces).toBe(5);
    expect(stats.utf8Bytes).toBe(15);
    expect(stats.eucKrBytes).toBe(10);
    expect(stats.words).toBe(1);
    expect(stats.lines).toBe(1);
    expect(stats.paragraphs).toBe(1);
  });

  it("공백·줄바꿈을 구분해 센다", () => {
    const stats = countText("안녕하세요\n\n반가워요");
    expect(stats.charsWithSpaces).toBe(11);
    expect(stats.charsWithoutSpaces).toBe(9);
    expect(stats.lines).toBe(3);
    expect(stats.paragraphs).toBe(2);
    expect(stats.words).toBe(2);
    expect(stats.utf8Bytes).toBe(29); // 한글 9자 × 3 + 줄바꿈 2
    expect(stats.eucKrBytes).toBe(20); // 한글 9자 × 2 + 줄바꿈 2
  });

  it("영문/숫자는 1바이트로 센다", () => {
    const stats = countText("Hello 123");
    expect(stats.charsWithSpaces).toBe(9);
    expect(stats.charsWithoutSpaces).toBe(8);
    expect(stats.utf8Bytes).toBe(9);
    expect(stats.eucKrBytes).toBe(9);
    expect(stats.words).toBe(2);
  });

  it("이모지는 1자, UTF-8 4바이트로 센다", () => {
    const stats = countText("😀");
    expect(stats.charsWithSpaces).toBe(1);
    expect(stats.utf8Bytes).toBe(4);
  });

  it("여러 줄 문단과 탭을 처리한다", () => {
    const stats = countText("첫째 줄\n둘째\t줄\n\n새 문단\n이어서");
    expect(stats.lines).toBe(5);
    expect(stats.paragraphs).toBe(2);
    expect(stats.charsWithoutSpaces).toBe("첫째줄둘째줄새문단이어서".length);
  });

  it("표시용 행과 복사용 요약을 만든다", () => {
    const stats = countText("가나다");
    const rows = statRows(stats);
    expect(rows).toHaveLength(7);
    expect(rows[0]).toEqual({ label: "공백 포함", value: "3자" });
    expect(rows[3].hint).toBe("한글 3바이트");
    const text = buildStatsText(stats);
    expect(text).toContain("공백 포함 3자 / 공백 제외 3자");
    expect(text).toContain("UTF-8 9 byte / EUC-KR 6 byte");
    expect(text).toContain("줄 1 / 문단 1");
  });
});
