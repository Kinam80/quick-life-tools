import { describe, expect, it } from "vitest";
import {
  buildCandidates,
  countSyllables,
  generateNames,
  LENGTHS,
  normalizeKeyword,
  PURPOSES,
  VIBES,
  type NamingLength,
  type NamingPurpose,
  type NamingVibe,
} from "../lib/naming";
import { createSeededRng } from "../lib/random";

function fitsLength(name: string, length: NamingLength): boolean {
  const size = countSyllables(name);
  if (length === "2") return size === 2;
  if (length === "3") return size === 3;
  return size >= 4;
}

describe("이름 조합기", () => {
  it("모든 용도 × 분위기 × 글자 수 조합에서 10개를 중복 없이 만든다", () => {
    for (const purpose of PURPOSES) {
      for (const vibe of VIBES) {
        for (const length of LENGTHS) {
          const names = generateNames(
            { purpose: purpose.id, vibe: vibe.id, length: length.id },
            10,
            createSeededRng(11),
          );
          expect(names, `${purpose.id}/${vibe.id}/${length.id}`).toHaveLength(10);
          expect(new Set(names).size).toBe(10);
          names.forEach((name) => {
            expect(fitsLength(name, length.id), `${name} (${length.id})`).toBe(true);
          });
        }
      }
    }
  });

  it("키워드를 넣으면 결과에 키워드가 들어간 후보가 포함된다", () => {
    const names = generateNames(
      { purpose: "brand", vibe: "warm", length: "4plus", keyword: "달빛" },
      10,
      createSeededRng(5),
    );
    expect(names).toHaveLength(10);
    expect(names.some((name) => name.includes("달빛"))).toBe(true);
    expect(names.filter((name) => name.includes("달빛")).length).toBeGreaterThanOrEqual(3);
  });

  it("키워드가 글자 수보다 길어도 결과 10개를 채운다", () => {
    const names = generateNames(
      { purpose: "game", vibe: "strong", length: "2", keyword: "불꽃전사" },
      10,
      createSeededRng(9),
    );
    expect(names).toHaveLength(10);
    expect(names.some((name) => name.includes("불꽃전사"))).toBe(true);
  });

  it("글자 수를 센다 (공백 제외)", () => {
    expect(countSyllables("달빛")).toBe(2);
    expect(countSyllables("퀵 생활")).toBe(3);
    expect(countSyllables("A1")).toBe(2);
  });

  it("키워드 공백·쉼표를 정리한다", () => {
    expect(normalizeKeyword(" 달 빛, ")).toBe("달빛");
    expect(normalizeKeyword(undefined)).toBe("");
  });

  it("후보 풀이 충분히 크고 중복이 없다", () => {
    const candidates = buildCandidates("character", "fun", "");
    expect(candidates.length).toBeGreaterThan(100);
    expect(new Set(candidates).size).toBe(candidates.length);
  });

  it("같은 시드면 같은 후보를 만든다", () => {
    const options = { purpose: "group" as NamingPurpose, vibe: "clean" as NamingVibe, length: "4plus" as NamingLength };
    const a = generateNames(options, 10, createSeededRng(21));
    const b = generateNames(options, 10, createSeededRng(21));
    expect(a).toEqual(b);
  });
});
