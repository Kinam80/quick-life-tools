import { describe, expect, it } from "vitest";
import {
  convertUnit,
  formatUnitValue,
  getCategory,
  getUnit,
  pyeongSummary,
  temperatureToCelsius,
  UNIT_CATEGORIES,
  unitDecimals,
} from "../lib/units";

describe("단위 변환기", () => {
  it("평 ↔ ㎡ 를 정확히 변환한다", () => {
    expect(convertUnit("area", 1, "pyeong", "m2")).toBeCloseTo(3.305785, 5);
    expect(convertUnit("area", 24, "pyeong", "m2")).toBeCloseTo(79.3388, 3);
    expect(convertUnit("area", 59, "m2", "pyeong")).toBeCloseTo(17.8475, 3);
    expect(convertUnit("area", 84, "m2", "pyeong")).toBeCloseTo(25.4101, 3);
  });

  it("인치·피트·마일을 cm/m/km 로 변환한다", () => {
    expect(convertUnit("length", 55, "inch", "cm")).toBeCloseTo(139.7, 6);
    expect(convertUnit("length", 27, "inch", "cm")).toBeCloseTo(68.58, 6);
    expect(convertUnit("length", 1, "ft", "cm")).toBeCloseTo(30.48, 6);
    expect(convertUnit("length", 1, "mile", "km")).toBeCloseTo(1.609344, 6);
    expect(convertUnit("length", 100, "cm", "m")).toBeCloseTo(1, 10);
  });

  it("온스·파운드를 g/kg 로 변환한다", () => {
    expect(convertUnit("weight", 1, "lb", "g")).toBeCloseTo(453.59237, 6);
    expect(convertUnit("weight", 5, "lb", "kg")).toBeCloseTo(2.26796, 5);
    expect(convertUnit("weight", 1, "oz", "g")).toBeCloseTo(28.349523125, 9);
    expect(convertUnit("weight", 500, "g", "kg")).toBeCloseTo(0.5, 10);
  });

  it("화씨 ↔ 섭씨를 변환한다", () => {
    expect(convertUnit("temperature", 32, "f", "c")).toBeCloseTo(0, 10);
    expect(convertUnit("temperature", 100, "c", "f")).toBeCloseTo(212, 10);
    expect(convertUnit("temperature", 36.5, "c", "f")).toBeCloseTo(97.7, 10);
    expect(convertUnit("temperature", 180, "c", "f")).toBeCloseTo(356, 10);
    expect(temperatureToCelsius(98.6, "f")).toBeCloseTo(37, 10);
  });

  it("같은 단위는 값을 그대로 돌려준다", () => {
    expect(convertUnit("length", 12.5, "inch", "inch")).toBe(12.5);
    expect(convertUnit("temperature", -4, "f", "f")).toBe(-4);
  });

  it("없는 단위는 NaN", () => {
    expect(Number.isNaN(convertUnit("length", 1, "nope", "cm"))).toBe(true);
    expect(Number.isNaN(convertUnit("area", Number.NaN, "pyeong", "m2"))).toBe(true);
  });

  it("카테고리 4종과 프리셋이 모두 채워져 있다", () => {
    expect(UNIT_CATEGORIES.map((item) => item.id)).toEqual(["area", "length", "weight", "temperature"]);
    for (const category of UNIT_CATEGORIES) {
      expect(category.presets.length).toBeGreaterThanOrEqual(4);
      expect(getCategory(category.id).defaultFrom).toBeTruthy();
      expect(getUnit(category.id, category.defaultTo)).toBeTruthy();
    }
  });

  it("표시 자릿수를 단위에 맞게 정한다", () => {
    expect(unitDecimals("m2")).toBe(2);
    expect(unitDecimals("c")).toBe(1);
    expect(formatUnitValue(79.3388, "m2")).toBe("79.34");
    expect(formatUnitValue(25.4101, "pyeong")).toBe("25.41");
    expect(formatUnitValue(36.5, "c")).toBe("36.5");
  });

  it("㎡ → 평 요약 문구", () => {
    expect(pyeongSummary(59)).toBe("17.8평");
    expect(pyeongSummary(84)).toBe("25.4평");
  });
});
