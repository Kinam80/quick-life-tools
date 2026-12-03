import { shuffle, type Rng } from "./random";

/** 이름·닉네임·팀명 조합기 — 옵션 조합마다 10개 후보를 즉시 만듭니다. */

export type NamingPurpose = "game" | "group" | "brand" | "character";
export type NamingVibe = "clean" | "fun" | "strong" | "warm";
export type NamingLength = "2" | "3" | "4plus";

export interface NamingOptions {
  purpose: NamingPurpose;
  vibe: NamingVibe;
  length: NamingLength;
  keyword?: string;
}

export const NAME_COUNT = 10;

export const PURPOSES: { id: NamingPurpose; label: string; icon: string }[] = [
  { id: "game", label: "게임 닉네임", icon: "🎮" },
  { id: "group", label: "모임/팀명", icon: "👥" },
  { id: "brand", label: "브랜드/채널명", icon: "🏷️" },
  { id: "character", label: "캐릭터 이름", icon: "🐣" },
];

export const VIBES: { id: NamingVibe; label: string; icon: string }[] = [
  { id: "clean", label: "깔끔한", icon: "🧊" },
  { id: "fun", label: "유쾌한", icon: "😆" },
  { id: "strong", label: "강렬한", icon: "🔥" },
  { id: "warm", label: "감성적인", icon: "🌙" },
];

export const LENGTHS: { id: NamingLength; label: string }[] = [
  { id: "2", label: "2글자" },
  { id: "3", label: "3글자" },
  { id: "4plus", label: "4글자 이상" },
];

interface VibeParts {
  /** 2글자 수식어 */
  mods: string[];
  /** 1글자 꼬리말 */
  tails: string[];
}

const VIBE_PARTS: Record<NamingVibe, VibeParts> = {
  clean: {
    mods: ["모던", "클린", "데일리", "미니멀", "스마트", "정석", "담백", "정갈", "단정", "소담", "하루", "오늘"],
    tails: ["봄", "별", "달", "빛", "숲", "물", "해", "솔"],
  },
  fun: {
    mods: ["통통", "방긋", "까르", "뿌잉", "앙증", "꿀잼", "히죽", "방실", "콩닥", "냠냠", "유쾌", "뜬금"],
    tails: ["콩", "뽀", "꿀", "짱", "냥", "뿡", "톡", "딱"],
  },
  strong: {
    mods: ["블랙", "파이어", "스톰", "크래시", "제로", "울프", "아이언", "버서크", "임팩트", "하드", "맥스", "다크"],
    tails: ["킹", "불", "칼", "검", "힘", "강", "쇠", "번"],
  },
  warm: {
    mods: ["달빛", "새벽", "노을", "안개", "별빛", "바람", "물결", "햇살", "고요", "초록", "하늘", "다정"],
    tails: ["솜", "별", "달", "꽃", "봄", "숲", "빛", "온"],
  },
};

interface PurposeParts {
  /** 2글자 명사 */
  nouns: string[];
  /** 1글자 짧은 말 */
  shorts: string[];
  /** 1~4글자 접미사 */
  suffixes: string[];
}

const PURPOSE_PARTS: Record<NamingPurpose, PurposeParts> = {
  game: {
    nouns: ["전사", "마법사", "기사", "사냥꾼", "슬레이어", "드래곤", "팬텀", "고스트", "닌자", "스나이퍼", "가디언", "헌터"],
    shorts: ["검", "활", "별", "달", "빛", "왕", "신", "칼", "불", "숲", "성", "혼"],
    suffixes: ["킹", "퀸", "소드", "나이트", "스톰", "헌터", "로드", "길드"],
  },
  group: {
    nouns: ["원정대", "모임", "클럽", "크루", "길드", "파티", "하우스", "라운지", "포럼", "멤버스", "스쿼드", "리그"],
    shorts: ["팀", "팬", "별", "달", "빛", "꿀", "숲", "밤", "봄", "컵"],
    suffixes: ["크루", "클럽", "팀", "길드", "하우스", "모임", "패밀리", "즈"],
  },
  brand: {
    nouns: ["스튜디오", "마켓", "랩", "하우스", "키친", "다이어리", "채널", "클래스", "워크스", "스토어", "팩토리", "노트"],
    shorts: ["숍", "랩", "백", "홈", "핏", "데이", "룸", "픽", "몰", "잇"],
    suffixes: ["랩", "스튜디오", "마켓", "웍스", "하우스", "데이", "클럽", "룸"],
  },
  character: {
    nouns: ["토끼", "고양이", "여우", "곰돌이", "다람이", "펭귄", "도깨비", "요정", "마녀", "용사", "로봇", "몽실이"],
    shorts: ["콩", "별", "솜", "몽", "뭉", "달", "빛", "꽃", "냥", "뽀"],
    suffixes: ["이", "군", "양", "봇", "요정", "대장", "공주", "왕자"],
  },
};

const LENGTH_RANGE: Record<NamingLength, { min: number; max: number }> = {
  "2": { min: 2, max: 2 },
  "3": { min: 3, max: 3 },
  "4plus": { min: 4, max: 30 },
};

export function countSyllables(name: string): number {
  return Array.from(name.replace(/\s+/g, "")).length;
}

export function normalizeKeyword(keyword: string | undefined): string {
  return (keyword ?? "").replace(/[\s,]/g, "").trim();
}

export function lengthLabel(length: NamingLength): string {
  return LENGTHS.find((item) => item.id === length)?.label ?? "";
}

/** 조합 가능한 모든 후보 (중복 제거) */
export function buildCandidates(
  purpose: NamingPurpose,
  vibe: NamingVibe,
  keyword = "",
): string[] {
  const { mods, tails } = VIBE_PARTS[vibe];
  const { nouns, shorts, suffixes } = PURPOSE_PARTS[purpose];
  const key = normalizeKeyword(keyword);
  const candidates: string[] = [];

  const push = (value: string) => {
    const name = value.trim();
    if (name) candidates.push(name);
  };

  for (const mod of mods) {
    for (const noun of nouns) push(`${mod}${noun}`);
    for (const short of shorts) push(`${mod}${short}`);
    push(mod);
  }
  for (const noun of nouns) {
    push(noun);
    for (const suffix of suffixes) push(`${noun}${suffix}`);
    for (const tail of tails) push(`${noun}${tail}`);
  }
  for (const short of shorts) {
    for (const suffix of suffixes) push(`${short}${suffix}`);
    for (const tail of tails) push(`${short}${tail}`);
  }

  if (key) {
    push(key);
    for (const mod of mods) push(`${mod}${key}`);
    for (const noun of nouns) push(`${key}${noun}`);
    for (const short of shorts) push(`${key}${short}`);
    for (const suffix of suffixes) push(`${key}${suffix}`);
    for (const tail of tails) push(`${key}${tail}`);
  }

  return Array.from(new Set(candidates));
}

export function generateNames(
  options: NamingOptions,
  count: number = NAME_COUNT,
  rng: Rng = Math.random,
): string[] {
  const { purpose, vibe, length } = options;
  const keyword = normalizeKeyword(options.keyword);
  const range = LENGTH_RANGE[length];
  const all = buildCandidates(purpose, vibe, keyword);
  const fits = (name: string) => {
    const size = countSyllables(name);
    return size >= range.min && size <= range.max;
  };

  const pool = all.filter(fits);
  const keywordFits = keyword
    ? all.filter((name) => name.includes(keyword) && fits(name))
    : [];
  const keywordAny = keyword ? all.filter((name) => name.includes(keyword)) : [];

  const picks: string[] = [];
  const add = (name: string) => {
    if (picks.length < count && !picks.includes(name)) picks.push(name);
  };

  if (keyword) {
    const preferred = shuffle(keywordFits.length > 0 ? keywordFits : keywordAny, rng);
    for (const name of preferred.slice(0, Math.min(4, count))) add(name);
  }

  for (const name of shuffle(pool, rng)) add(name);
  if (picks.length < count) {
    // 후보가 부족한 극단적 조합(키워드가 매우 길 때)에서만 글자 수를 완화합니다.
    for (const name of shuffle(all, rng)) add(name);
  }

  return picks.slice(0, count);
}
