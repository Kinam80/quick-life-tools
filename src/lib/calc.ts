/** 더치페이 정산 + 퍼센트 계산 — 순수 함수 모음 */

export type RoundingUnit = 10 | 100 | 1000;
export type RoundingMode = "ceil" | "floor";

export const ROUNDING_UNITS: RoundingUnit[] = [10, 100, 1000];
export const MIN_PEOPLE = 2;
export const MAX_PEOPLE = 20;

export interface SplitInput {
  total: number;
  people: number;
  unit: RoundingUnit;
  mode: RoundingMode;
}

export interface SplitResult {
  total: number;
  people: number;
  unit: RoundingUnit;
  mode: RoundingMode;
  /** 나누기 전 1인당 금액 */
  rawPerPerson: number;
  /** 단위로 올림/버림한 1인당 금액 */
  perPerson: number;
  /** 실제로 걷히는 총액 (perPerson × people) */
  collected: number;
  /** 내야 할 돈과 걷힌 돈의 차이. 양수=남음, 음수=더 걷힘 */
  remainder: number;
}

export function clampPeople(people: number): number {
  if (!Number.isFinite(people)) return MIN_PEOPLE;
  return Math.min(MAX_PEOPLE, Math.max(MIN_PEOPLE, Math.round(people)));
}

export function splitBill(input: SplitInput): SplitResult | null {
  const { total, unit, mode } = input;
  if (!Number.isFinite(total) || total <= 0) return null;
  const people = clampPeople(input.people);
  const rawPerPerson = total / people;
  const perPerson =
    mode === "ceil"
      ? Math.ceil(rawPerPerson / unit) * unit
      : Math.floor(rawPerPerson / unit) * unit;
  const collected = perPerson * people;

  return {
    total,
    people,
    unit,
    mode,
    rawPerPerson,
    perPerson,
    collected,
    remainder: total - collected,
  };
}

/** 카카오톡에 그대로 붙여넣을 정산 문구 */
export function buildSettlementText(result: SplitResult): string {
  const modeLabel = result.mode === "ceil" ? `${result.unit.toLocaleString("ko-KR")}원 올림` : `${result.unit.toLocaleString("ko-KR")}원 버림`;
  const lines = [
    "🧾 정산 결과",
    `총 ${result.total.toLocaleString("ko-KR")}원 · ${result.people}명`,
    `1인당 ${result.perPerson.toLocaleString("ko-KR")}원 (${modeLabel})`,
    `${result.people}명 × ${result.perPerson.toLocaleString("ko-KR")}원 = ${result.collected.toLocaleString("ko-KR")}원`,
  ];

  if (result.remainder > 0) {
    lines.push(`${result.remainder.toLocaleString("ko-KR")}원 남음`);
  } else if (result.remainder < 0) {
    lines.push(`${Math.abs(result.remainder).toLocaleString("ko-KR")}원 더 걷힘`);
  } else {
    lines.push("딱 맞아떨어져요");
  }

  lines.push("", `각자 ${result.perPerson.toLocaleString("ko-KR")}원 보내 주세요!`);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ *
 * 퍼센트 계산 3종
 * ------------------------------------------------------------------ */

/** A의 B% */
export function percentOf(base: number, percent: number): number {
  if (!Number.isFinite(base) || !Number.isFinite(percent)) return NaN;
  return (base * percent) / 100;
}

export interface DiscountResult {
  price: number;
  percent: number;
  discount: number;
  final: number;
}

/** A에서 B% 할인 */
export function applyDiscount(price: number, percent: number): DiscountResult {
  const discount = percentOf(price, percent);
  return { price, percent, discount, final: price - discount };
}

export interface ChangeResult {
  from: number;
  to: number;
  change: number;
  /** 기준값이 0이면 계산 불가 → null */
  percent: number | null;
  direction: "increase" | "decrease" | "same";
}

/** A가 B로 변하면 몇 % 증감 */
export function percentChange(from: number, to: number): ChangeResult {
  const change = to - from;
  const direction = change > 0 ? "increase" : change < 0 ? "decrease" : "same";
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === 0) {
    return { from, to, change, percent: null, direction };
  }
  return { from, to, change, percent: (change / Math.abs(from)) * 100, direction };
}
