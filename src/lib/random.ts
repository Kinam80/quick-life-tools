/** 랜덤 뽑기·순서 정하기 — 결정적 테스트를 위해 RNG를 주입할 수 있습니다. */

export type Rng = () => number;

/** mulberry32: 테스트/재현용 시드 난수 */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 줄바꿈 또는 쉼표로 구분된 항목을 정리합니다. (중복 제거, 빈 줄 무시) */
export function parseItems(input: string): string[] {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const raw of (input ?? "").split(/[\n,]+/)) {
    const item = raw.trim().replace(/\s+/g, " ");
    if (!item || seen.has(item)) continue;
    seen.add(item);
    items.push(item);
  }
  return items;
}

/** Fisher–Yates 셔플 (원본은 건드리지 않음) */
export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const random = Math.min(0.999999999, Math.max(0, rng()));
    const j = Math.floor(random * (i + 1));
    const a = result[i];
    const b = result[j];
    result[i] = b;
    result[j] = a;
  }
  return result;
}

export interface PickOptions {
  rng?: Rng;
  /** 이전 당첨자 — 남은 항목에서만 다시 뽑습니다. */
  exclude?: readonly string[];
}

/** 중복 없이 count명을 뽑습니다. 후보가 부족하면 남은 인원만큼만 돌려줍니다. */
export function pickWinners(
  items: readonly string[],
  count: number,
  options: PickOptions = {},
): string[] {
  const rng = options.rng ?? Math.random;
  const excluded = new Set(options.exclude ?? []);
  const pool = items.filter((item) => !excluded.has(item));
  if (pool.length === 0) return [];
  const desired = Math.max(1, Math.min(Math.floor(count) || 1, pool.length));
  return shuffle(pool, rng).slice(0, desired);
}

/** 이전 당첨자를 제외하면 남는 후보 수 */
export function remainingCandidates(items: readonly string[], exclude: readonly string[] = []): string[] {
  const excluded = new Set(exclude);
  return items.filter((item) => !excluded.has(item));
}

export interface RankedParticipant {
  order: number;
  name: string;
}

/** 참가자 전원의 발표/진행 순서를 무작위로 정합니다. */
export function rankParticipants(
  items: readonly string[],
  rng: Rng = Math.random,
): RankedParticipant[] {
  return shuffle(items, rng).map((name, index) => ({ order: index + 1, name }));
}

/** 뽑기 애니메이션 중 보여 줄 미리보기 (당첨자와 무관한 무작위 표본) */
export function previewSample(items: readonly string[], count: number, rng: Rng = Math.random): string[] {
  if (items.length === 0) return [];
  const desired = Math.max(1, Math.min(count, items.length));
  return shuffle(items, rng).slice(0, desired);
}
