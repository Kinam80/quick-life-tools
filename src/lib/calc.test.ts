import { describe, expect, it } from "vitest";
import {
  applyDiscount,
  buildSettlementText,
  clampPeople,
  percentChange,
  percentOf,
  splitBill,
} from "../lib/calc";

describe("더치페이 정산", () => {
  it("100원 올림: 1인당 금액과 더 걷히는 금액을 계산한다", () => {
    const result = splitBill({ total: 87000, people: 4, unit: 100, mode: "ceil" });
    expect(result).not.toBeNull();
    expect(result?.rawPerPerson).toBe(21750);
    expect(result?.perPerson).toBe(21800);
    expect(result?.collected).toBe(87200);
    expect(result?.remainder).toBe(-200);
  });

  it("100원 버림: 남는 금액을 계산한다", () => {
    const result = splitBill({ total: 87000, people: 4, unit: 100, mode: "floor" });
    expect(result?.perPerson).toBe(21700);
    expect(result?.collected).toBe(86800);
    expect(result?.remainder).toBe(200);
  });

  it("1,000원 단위 올림도 동작한다", () => {
    const result = splitBill({ total: 87000, people: 4, unit: 1000, mode: "ceil" });
    expect(result?.perPerson).toBe(22000);
    expect(result?.remainder).toBe(-1000);
  });

  it("딱 떨어지는 경우 remainder 는 0", () => {
    const result = splitBill({ total: 40000, people: 4, unit: 100, mode: "ceil" });
    expect(result?.perPerson).toBe(10000);
    expect(result?.remainder).toBe(0);
  });

  it("금액이 없으면 null, 인원은 2~20으로 보정한다", () => {
    expect(splitBill({ total: 0, people: 4, unit: 100, mode: "ceil" })).toBeNull();
    expect(splitBill({ total: -100, people: 4, unit: 100, mode: "ceil" })).toBeNull();
    expect(splitBill({ total: 30000, people: 1, unit: 100, mode: "ceil" })?.people).toBe(2);
    expect(splitBill({ total: 30000, people: 99, unit: 100, mode: "ceil" })?.people).toBe(20);
    expect(clampPeople(Number.NaN)).toBe(2);
  });

  it("카카오톡 정산 문구를 만든다", () => {
    const result = splitBill({ total: 87000, people: 4, unit: 100, mode: "ceil" })!;
    const text = buildSettlementText(result);
    expect(text).toContain("총 87,000원 · 4명");
    expect(text).toContain("1인당 21,800원 (100원 올림)");
    expect(text).toContain("4명 × 21,800원 = 87,200원");
    expect(text).toContain("200원 더 걷힘");
    expect(text).toContain("각자 21,800원 보내 주세요!");
  });

  it("버림으로 남는 경우와 딱 맞는 경우 문구", () => {
    const floor = splitBill({ total: 87000, people: 4, unit: 100, mode: "floor" })!;
    expect(buildSettlementText(floor)).toContain("200원 남음");
    const exact = splitBill({ total: 40000, people: 4, unit: 100, mode: "ceil" })!;
    expect(buildSettlementText(exact)).toContain("딱 맞아떨어져요");
  });
});

describe("퍼센트 계산", () => {
  it("A의 B%", () => {
    expect(percentOf(300000, 15)).toBe(45000);
    expect(percentOf(1000, 0)).toBe(0);
    expect(percentOf(1234, 12.5)).toBeCloseTo(154.25, 6);
  });

  it("A에서 B% 할인", () => {
    const result = applyDiscount(50000, 20);
    expect(result.discount).toBe(10000);
    expect(result.final).toBe(40000);
  });

  it("A가 B로 변한 증감률", () => {
    expect(percentChange(100, 120).percent).toBeCloseTo(20, 10);
    expect(percentChange(100, 120).direction).toBe("increase");
    expect(percentChange(120, 100).percent).toBeCloseTo(-16.6667, 3);
    expect(percentChange(120, 100).direction).toBe("decrease");
    expect(percentChange(50, 50).direction).toBe("same");
    expect(percentChange(0, 50).percent).toBeNull();
  });
});
