import { isToolId, type ToolId } from "./tools";

/**
 * localStorage 안전 래퍼 + 최근 사용 도구/즐겨찾기 저장.
 *
 * - window/localStorage 가 없는 환경(SSR, 테스트)에서는 조용히 기본값으로 동작합니다.
 * - 저장된 JSON이 깨져 있어도 앱이 죽지 않도록 항상 검증합니다.
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const RECENT_TOOLS_KEY = "qlt:recent:v1";
export const NAMING_FAVORITES_KEY = "qlt:naming:favorites:v1";
export const RATE_CACHE_KEY = "qlt:fx:cache:v1";
export const RECENT_TOOLS_LIMIT = 3;

export function getStorage(): StorageLike | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage ?? null;
  } catch {
    // 사생활 보호 모드 등에서 접근이 막힌 경우
    return null;
  }
}

export function readJSON<T>(
  key: string,
  fallback: T,
  storage: StorageLike | null = getStorage(),
): T {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJSON(
  key: string,
  value: unknown,
  storage: StorageLike | null = getStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ *
 * 최근 사용한 도구 (최대 3개)
 * ------------------------------------------------------------------ */

export function parseRecentTools(raw: unknown): ToolId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<ToolId>();
  const result: ToolId[] = [];
  for (const value of raw) {
    if (typeof value !== "string" || !isToolId(value) || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
    if (result.length >= RECENT_TOOLS_LIMIT) break;
  }
  return result;
}

export function loadRecentTools(storage: StorageLike | null = getStorage()): ToolId[] {
  return parseRecentTools(readJSON<unknown>(RECENT_TOOLS_KEY, null, storage));
}

/** 가장 앞에 추가하고 최대 3개만 유지합니다. */
export function pushRecentTool(
  id: ToolId,
  storage: StorageLike | null = getStorage(),
): ToolId[] {
  const current = loadRecentTools(storage);
  const next = [id, ...current.filter((item) => item !== id)].slice(0, RECENT_TOOLS_LIMIT);
  writeJSON(RECENT_TOOLS_KEY, next, storage);
  return next;
}

/* ------------------------------------------------------------------ *
 * 이름 조합기 즐겨찾기
 * ------------------------------------------------------------------ */

export type NamingFavorites = Record<string, string[]>;

export function parseFavorites(raw: unknown): NamingFavorites {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: NamingFavorites = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(value)) continue;
    const names = value.filter(
      (item): item is string => typeof item === "string" && item.trim().length > 0,
    );
    if (names.length > 0) result[key] = Array.from(new Set(names)).slice(0, 100);
  }
  return result;
}

export function loadFavorites(storage: StorageLike | null = getStorage()): NamingFavorites {
  return parseFavorites(readJSON<unknown>(NAMING_FAVORITES_KEY, null, storage));
}

export function toggleFavorite(
  purpose: string,
  name: string,
  storage: StorageLike | null = getStorage(),
): { favorites: NamingFavorites; saved: boolean } {
  const favorites = loadFavorites(storage);
  const current = favorites[purpose] ?? [];
  const exists = current.includes(name);
  const nextList = exists ? current.filter((item) => item !== name) : [name, ...current];
  const next: NamingFavorites = { ...favorites };
  if (nextList.length === 0) {
    delete next[purpose];
  } else {
    next[purpose] = nextList.slice(0, 100);
  }
  writeJSON(NAMING_FAVORITES_KEY, next, storage);
  return { favorites: next, saved: !exists };
}

export function isFavorite(
  favorites: NamingFavorites,
  purpose: string,
  name: string,
): boolean {
  return (favorites[purpose] ?? []).includes(name);
}
