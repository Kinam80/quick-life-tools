import { describe, expect, it } from "vitest";
import {
  createSeededRng,
  parseItems,
  pickWinners,
  previewSample,
  rankParticipants,
  remainingCandidates,
  shuffle,
} from "../lib/random";

describe("랜덤 뽑기", () => {
  it("줄바꿈·쉼표로 항목을 나누고 공백/중복을 정리한다", () => {
    expect(parseItems("김치찌개, 된장찌개\n 짜장면 ,, 김치찌개\n\n")).toEqual([
      "김치찌개",
      "된장찌개",
      "짜장면",
    ]);
    expect(parseItems("")).toEqual([]);
    expect(parseItems("   ")).toEqual([]);
  });

  it("시드 난수는 같은 시드에서 같은 결과를 낸다", () => {
    const a = shuffle([1, 2, 3, 4, 5], createSeededRng(42));
    const b = shuffle([1, 2, 3, 4, 5], createSeededRng(42));
    expect(a).toEqual(b);
    expect(a.slice().sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it("셔플은 원본을 바꾸지 않는다", () => {
    const original = ["a", "b", "c"];
    shuffle(original, createSeededRng(1));
    expect(original).toEqual(["a", "b", "c"]);
  });

  it("중복 없이 원하는 인원만큼 뽑는다", () => {
    const items = ["a", "b", "c", "d", "e"];
    const winners = pickWinners(items, 3, { rng: createSeededRng(7) });
    expect(winners).toHaveLength(3);
    expect(new Set(winners).size).toBe(3);
    winners.forEach((winner) => expect(items).toContain(winner));
  });

  it("후보보다 많이 뽑으면 후보 수만큼만 돌려준다", () => {
    expect(pickWinners(["a", "b"], 5)).toHaveLength(2);
  });

  it("이전 당첨자를 제외하고 다시 뽑는다", () => {
    const items = ["a", "b", "c"];
    const winners = pickWinners(items, 2, { exclude: ["a"] });
    expect(winners).toHaveLength(2);
    expect(winners).not.toContain("a");
    expect(remainingCandidates(items, ["a", "b"])).toEqual(["c"]);
    expect(pickWinners(items, 1, { exclude: ["a", "b", "c"] })).toEqual([]);
  });

  it("참가자 전원의 순서를 1번부터 겹치지 않게 정한다", () => {
    const names = ["기남", "지수", "민준", "서연", "도윤"];
    const ranked = rankParticipants(names, createSeededRng(3));
    expect(ranked.map((item) => item.order)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(ranked.map((item) => item.name))).toEqual(new Set(names));
  });

  it("애니메이션 미리보기는 요청한 개수만큼 준다", () => {
    const items = ["a", "b", "c"];
    expect(previewSample(items, 2, createSeededRng(2))).toHaveLength(2);
    expect(previewSample(items, 9, createSeededRng(2))).toHaveLength(3);
    expect(previewSample([], 2)).toEqual([]);
  });
});
