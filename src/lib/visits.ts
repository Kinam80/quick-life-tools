import { getStorage, readJSON, writeJSON, type StorageLike } from "./storage";

/**
 * 방문 기록 — 두 가지를 섞지 않고 따로 보여 줍니다.
 *
 * 1) `qlt:stats:v1` (localStorage)
 *    이 브라우저에서 이 사이트를 몇 번 열었고 어떤 도구를 봤는지. 기기 밖으로 나가지 않습니다.
 * 2) 누적 방문 카운터 (공개 무료 카운터 API, abacus.jasoncameron.dev)
 *    사이트 전체 방문(브라우저 세션 기준)을 세는 아주 단순한 공개 카운터입니다.
 *    응답을 받지 못하면 숫자를 지어내지 않고 "집계 서버에 연결할 수 없음"으로 표시합니다.
 *
 * 값은 언제나 실제 집계 결과만 보여 줍니다. 추정치·가짜 숫자는 쓰지 않습니다.
 */

export const LOCAL_STATS_KEY = "qlt:stats:v1";
export const COUNTER_SESSION_KEY = "qlt:counter:session:v1";

/** 카운터 네임스페이스. 빈 값이나 "off" 면 카운터를 전혀 호출하지 않습니다. */
export const VISIT_COUNTER_NAMESPACE: string = (
  import.meta.env.VITE_VISIT_COUNTER_NAMESPACE ?? "kinam80-quick-life-tools"
).trim();
export const VISIT_COUNTER_KEY = "visits";
export const COUNTER_BASE_URL = "https://abacus.jasoncameron.dev";
export const COUNTER_TIMEOUT_MS = 6000;

/* ------------------------------------------------------------------ *
 * 1) 이 브라우저의 이용 기록 (localStorage)
 * ------------------------------------------------------------------ */

export interface LocalStats {
  /** 이 브라우저에서 사이트를 연 횟수 */
  opens: number;
  /** 처음 연 시각 (ISO) */
  firstSeen: string;
  /** 마지막으로 연 시각 (ISO) */
  lastSeen: string;
  /** 화면(도구)별로 연 횟수. 키는 `/currency` 같은 라우트 경로 */
  routes: Record<string, number>;
}

export function emptyStats(now: string): LocalStats {
  return { opens: 0, firstSeen: now, lastSeen: now, routes: {} };
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

/** 저장된 JSON 이 깨져 있어도 앱이 죽지 않도록 항상 검증합니다. */
export function parseLocalStats(raw: unknown, now: string): LocalStats {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyStats(now);
  const source = raw as Record<string, unknown>;
  const opens = typeof source.opens === "number" && Number.isFinite(source.opens) && source.opens > 0
    ? Math.floor(source.opens)
    : 0;

  const routes: Record<string, number> = {};
  if (source.routes && typeof source.routes === "object" && !Array.isArray(source.routes)) {
    for (const [key, value] of Object.entries(source.routes as Record<string, unknown>)) {
      if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
      if (!key.startsWith("/")) continue;
      routes[key] = Math.floor(value);
    }
  }

  return {
    opens,
    firstSeen: isIsoDate(source.firstSeen) ? source.firstSeen : now,
    lastSeen: isIsoDate(source.lastSeen) ? source.lastSeen : now,
    routes,
  };
}

export function loadStats(
  now: string = new Date().toISOString(),
  storage: StorageLike | null = getStorage(),
): LocalStats {
  return parseLocalStats(readJSON<unknown>(LOCAL_STATS_KEY, null, storage), now);
}

/** 사이트를 열 때 한 번 호출합니다. 열람 횟수와 마지막 방문 시각을 갱신합니다. */
export function recordOpen(
  now: Date = new Date(),
  storage: StorageLike | null = getStorage(),
): LocalStats {
  const iso = now.toISOString();
  const current = loadStats(iso, storage);
  const next: LocalStats = {
    opens: current.opens + 1,
    firstSeen: current.firstSeen,
    lastSeen: iso,
    routes: current.routes,
  };
  writeJSON(LOCAL_STATS_KEY, next, storage);
  return next;
}

/** 화면(도구) 조회를 기록합니다. */
export function recordRoute(
  route: string,
  now: Date = new Date(),
  storage: StorageLike | null = getStorage(),
): LocalStats {
  const iso = now.toISOString();
  const current = loadStats(iso, storage);
  const routes = { ...current.routes, [route]: (current.routes[route] ?? 0) + 1 };
  const next: LocalStats = { ...current, lastSeen: iso, routes };
  writeJSON(LOCAL_STATS_KEY, next, storage);
  return next;
}

export function clearStats(storage: StorageLike | null = getStorage()): void {
  try {
    storage?.removeItem(LOCAL_STATS_KEY);
  } catch {
    // 저장소 접근이 막혀 있으면 지울 것도 없습니다.
  }
}

/** 가장 많이 연 화면 (동률이면 먼저 기록된 화면) */
export function topRoute(stats: LocalStats): { route: string; count: number } | null {
  let best: { route: string; count: number } | null = null;
  for (const [route, count] of Object.entries(stats.routes)) {
    if (!best || count > best.count) best = { route, count };
  }
  return best;
}

/* ------------------------------------------------------------------ *
 * 2) 누적 방문 카운터 (공개 무료 API)
 * ------------------------------------------------------------------ */

export function counterEnabled(namespace: string = VISIT_COUNTER_NAMESPACE): boolean {
  const value = namespace.trim();
  return value !== "" && value.toLowerCase() !== "off";
}

function getSessionStorage(): StorageLike | null {
  try {
    if (typeof window === "undefined") return null;
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function counterUrl(action: "hit" | "get", namespace: string): string {
  return `${COUNTER_BASE_URL}/${action}/${encodeURIComponent(namespace)}/${encodeURIComponent(
    VISIT_COUNTER_KEY,
  )}`;
}

/** 응답에서 숫자만 꺼냅니다. 형식이 다르면 null (숫자를 지어내지 않습니다). */
export function parseCounterResponse(raw: unknown): number | null {
  if (!raw || typeof raw !== "object") return null;
  const value = (raw as { value?: unknown }).value;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return Math.floor(value);
}

async function requestCounter(
  action: "hit" | "get",
  namespace: string = VISIT_COUNTER_NAMESPACE,
): Promise<number | null> {
  if (!counterEnabled(namespace)) return null;
  if (typeof fetch !== "function") return null;

  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), COUNTER_TIMEOUT_MS)
    : null;

  try {
    // abacus 는 GET 으로 hit/get 을 구분합니다. (POST 는 308 로 안내 페이지로 넘어갑니다)
    const response = await fetch(counterUrl(action, namespace), {
      method: "GET",
      headers: { accept: "application/json" },
      signal: controller?.signal,
      // 카운터는 공개 집계라 쿠키·인증 정보가 필요 없습니다.
      credentials: "omit",
      cache: "no-store",
    });
    if (!response.ok) return null;
    return parseCounterResponse(await response.json());
  } catch {
    // 광고 차단기·네트워크 오류·서비스 장애 — 화면은 숫자 없이 정상 동작해야 합니다.
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** 지금까지의 누적 방문 수를 읽습니다. 실패하면 null. */
export function readVisitCount(namespace: string = VISIT_COUNTER_NAMESPACE): Promise<number | null> {
  return requestCounter("get", namespace);
}

/**
 * 브라우저 세션마다 한 번만 방문을 셉니다.
 * (새로고침·라우트 이동으로 부풀리지 않기 위해 sessionStorage 로 한 번만 기록)
 */
export async function hitVisitOncePerSession(
  namespace: string = VISIT_COUNTER_NAMESPACE,
  session: StorageLike | null = getSessionStorage(),
): Promise<number | null> {
  if (!counterEnabled(namespace)) return null;

  try {
    if (session?.getItem(COUNTER_SESSION_KEY)) return null;
  } catch {
    // sessionStorage 접근이 막히면 그냥 이번 한 번만 셉니다.
  }

  const value = await requestCounter("hit", namespace);
  if (value !== null) {
    try {
      session?.setItem(COUNTER_SESSION_KEY, new Date().toISOString());
    } catch {
      // 저장이 막혀도 집계 자체는 이미 끝났습니다.
    }
  }
  return value;
}
