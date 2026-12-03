/** 생활 단위 변환 — 모든 변환은 순수 함수라 UI 없이 테스트할 수 있습니다. */

export type UnitCategory = "area" | "length" | "weight" | "temperature";

export interface UnitDef {
  id: string;
  /** 화면에 보이는 이름 */
  label: string;
  symbol: string;
  /** 기준 단위로 바꾸는 계수 (온도는 별도 공식) */
  toBase: number;
}

export interface Preset {
  label: string;
  unitId: string;
  value: number;
}

export interface CategoryDef {
  id: UnitCategory;
  label: string;
  icon: string;
  units: UnitDef[];
  defaultFrom: string;
  defaultTo: string;
  presets: Preset[];
  /** 입력 필드에 붙는 예시 */
  placeholder: string;
}

const PYEONG_TO_M2 = 3.3057851239669422;

export const UNIT_CATEGORIES: CategoryDef[] = [
  {
    id: "area",
    label: "넓이",
    icon: "🏠",
    defaultFrom: "pyeong",
    defaultTo: "m2",
    placeholder: "예: 24",
    units: [
      { id: "pyeong", label: "평", symbol: "평", toBase: PYEONG_TO_M2 },
      { id: "m2", label: "제곱미터", symbol: "㎡", toBase: 1 },
      { id: "km2", label: "제곱킬로미터", symbol: "㎢", toBase: 1_000_000 },
    ],
    presets: [
      { label: "10평", unitId: "pyeong", value: 10 },
      { label: "24평", unitId: "pyeong", value: 24 },
      { label: "32평", unitId: "pyeong", value: 32 },
      { label: "59㎡", unitId: "m2", value: 59 },
      { label: "84㎡", unitId: "m2", value: 84 },
    ],
  },
  {
    id: "length",
    label: "길이",
    icon: "📏",
    defaultFrom: "inch",
    defaultTo: "cm",
    placeholder: "예: 55",
    units: [
      { id: "inch", label: "인치", symbol: "in", toBase: 0.0254 },
      { id: "cm", label: "센티미터", symbol: "cm", toBase: 0.01 },
      { id: "m", label: "미터", symbol: "m", toBase: 1 },
      { id: "km", label: "킬로미터", symbol: "km", toBase: 1000 },
      { id: "ft", label: "피트", symbol: "ft", toBase: 0.3048 },
      { id: "mile", label: "마일", symbol: "mi", toBase: 1609.344 },
    ],
    presets: [
      { label: "27인치", unitId: "inch", value: 27 },
      { label: "55인치", unitId: "inch", value: 55 },
      { label: "65인치", unitId: "inch", value: 65 },
      { label: "100cm", unitId: "cm", value: 100 },
    ],
  },
  {
    id: "weight",
    label: "무게",
    icon: "⚖️",
    defaultFrom: "lb",
    defaultTo: "kg",
    placeholder: "예: 1",
    units: [
      { id: "g", label: "그램", symbol: "g", toBase: 1 },
      { id: "kg", label: "킬로그램", symbol: "kg", toBase: 1000 },
      { id: "oz", label: "온스", symbol: "oz", toBase: 28.349523125 },
      { id: "lb", label: "파운드", symbol: "lb", toBase: 453.59237 },
    ],
    presets: [
      { label: "1lb", unitId: "lb", value: 1 },
      { label: "5lb", unitId: "lb", value: 5 },
      { label: "500g", unitId: "g", value: 500 },
      { label: "1kg", unitId: "kg", value: 1 },
    ],
  },
  {
    id: "temperature",
    label: "온도",
    icon: "🌡️",
    defaultFrom: "f",
    defaultTo: "c",
    placeholder: "예: 98.6",
    units: [
      { id: "c", label: "섭씨", symbol: "°C", toBase: 1 },
      { id: "f", label: "화씨", symbol: "°F", toBase: 1 },
    ],
    presets: [
      { label: "32°F", unitId: "f", value: 32 },
      { label: "100°F", unitId: "f", value: 100 },
      { label: "36.5°C", unitId: "c", value: 36.5 },
      { label: "180°C", unitId: "c", value: 180 },
    ],
  },
];

export const CATEGORY_MAP: Record<UnitCategory, CategoryDef> = UNIT_CATEGORIES.reduce(
  (acc, category) => {
    acc[category.id] = category;
    return acc;
  },
  {} as Record<UnitCategory, CategoryDef>,
);

export function getCategory(id: UnitCategory): CategoryDef {
  return CATEGORY_MAP[id];
}

export function getUnit(category: UnitCategory, unitId: string): UnitDef | undefined {
  return CATEGORY_MAP[category].units.find((unit) => unit.id === unitId);
}

export function temperatureToCelsius(value: number, from: "c" | "f"): number {
  return from === "c" ? value : ((value - 32) * 5) / 9;
}

export function celsiusToTemperature(celsius: number, to: "c" | "f"): number {
  return to === "c" ? celsius : (celsius * 9) / 5 + 32;
}

/** 단위 변환의 핵심. 같은 단위면 값을 그대로 돌려줍니다. */
export function convertUnit(
  category: UnitCategory,
  value: number,
  fromId: string,
  toId: string,
): number {
  if (!Number.isFinite(value)) return NaN;

  if (category === "temperature") {
    const celsius = temperatureToCelsius(value, fromId === "f" ? "f" : "c");
    return celsiusToTemperature(celsius, toId === "f" ? "f" : "c");
  }

  const from = getUnit(category, fromId);
  const to = getUnit(category, toId);
  if (!from || !to) return NaN;
  return (value * from.toBase) / to.toBase;
}

/** 단위에 어울리는 소수 자릿수 — ㎡는 2자리, cm는 1자리 정도만 보여 줍니다. */
export function unitDecimals(unitId: string): number {
  if (unitId === "c" || unitId === "f") return 1;
  if (unitId === "m2" || unitId === "km2") return 2;
  if (unitId === "km" || unitId === "mile") return 3;
  return 2;
}

export function formatUnitValue(value: number, unitId: string): string {
  if (!Number.isFinite(value)) return "-";
  return value.toLocaleString("ko-KR", {
    maximumFractionDigits: unitDecimals(unitId),
  });
}

/** 평 → ㎡ 설명 문구에 쓰는 "전용면적 59㎡ ≈ 17.8평" 같은 요약 */
export function pyeongSummary(m2: number): string {
  return `${(m2 / PYEONG_TO_M2).toFixed(1)}평`;
}
