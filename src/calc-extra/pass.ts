/**
 * 시크릿 가든 출입증(기기 인증) — 기기 토큰 저장 · 1회용 초대 코드 정리.
 *
 * - 기기 출입증 토큰: 브라우저(localStorage)에 방별로 보관합니다(`garden:pass:<방>`).
 *   서버에는 SHA-256 해시만 저장되고, 요청마다 헤더 `X-Garden-Pass`(쉼표 구분)로 보냅니다.
 * - 1회용 초대 코드: 방 안 허용 기기가 발급한 8자리 코드(예: ABCD-EFGH)를 입력하면
 *   서버가 이 기기의 토큰을 등록해 줍니다. 코드는 한 번 쓰면 사라집니다.
 * - 브라우저 데이터 삭제·시크릿 모드·기기 변경 시 토큰이 사라지므로 출입증을 다시 받아야 합니다.
 */

export const PASS_STORAGE_PREFIX = "garden:pass:";
export const PASS_HEADER = "X-Garden-Pass";
/** 서버의 PASS_TOKEN_RE 와 같은 규칙 — 무작위 base64url 32자 이상 */
export const PASS_TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;
export const INVITE_CODE_LENGTH = 8;

/** localStorage 를 못 쓰는 환경(시크릿 모드 저장 실패 등)에서 쓰는 이번 화면 한정 저장소 */
const memoryTokens = new Map<string, string>();

/** 테스트용 — 메모리 대체 저장소를 비웁니다. */
export function resetMemoryPassTokens(): void {
  memoryTokens.clear();
}

function storageKey(roomId: string): string {
  return `${PASS_STORAGE_PREFIX}${roomId}`;
}

/** 무작위 기기 출입증 토큰(32바이트 → base64url 43자). `crypto.getRandomValues` 사용. */
export function generatePassToken(): string {
  const bytes = new Uint8Array(32);
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** `abcd-efgh` · `abcd efgh` → `ABCDEFGH` (하이픈·공백 제거, 대문자) */
export function normalizeInviteCode(raw: string): string {
  return (raw || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

/** `ABCDEFGH` → `ABCD-EFGH` (콘솔·입력칸에 보여 줄 때) */
export function formatInviteCode(code: string): string {
  const normalized = normalizeInviteCode(code);
  if (normalized.length !== INVITE_CODE_LENGTH) return normalized;
  return `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
}

/** 8자리 초대 코드로 볼 수 있는지(비어 있거나 짧으면 false) */
export function isInviteCodeShape(raw: string): boolean {
  return /^[A-Z0-9]{8}$/.test(normalizeInviteCode(raw));
}

/** 이 방의 내 기기 출입증 토큰(없으면 "") */
export function loadPassToken(roomId: string): string {
  if (!roomId) return "";
  try {
    const saved = (window.localStorage.getItem(storageKey(roomId)) || "").trim();
    if (PASS_TOKEN_RE.test(saved)) return saved;
  } catch {
    /* localStorage 를 못 쓰면 메모리 값을 쓴다 */
  }
  return memoryTokens.get(roomId) || "";
}

export function savePassToken(roomId: string, token: string): void {
  const clean = (token || "").trim();
  if (!roomId || !PASS_TOKEN_RE.test(clean)) return;
  memoryTokens.set(roomId, clean);
  try {
    window.localStorage.setItem(storageKey(roomId), clean);
  } catch {
    /* 저장소를 못 쓰면 이번 화면에서만 쓴다 */
  }
}

export function removePassToken(roomId: string): void {
  if (!roomId) return;
  memoryTokens.delete(roomId);
  try {
    window.localStorage.removeItem(storageKey(roomId));
  } catch {
    /* noop */
  }
}

/** 이 기기에 저장된 모든 방의 출입증 토큰 { roomId: token } */
export function loadAllPassTokens(): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [roomId, token] of memoryTokens.entries()) result[roomId] = token;
  try {
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (!key || !key.startsWith(PASS_STORAGE_PREFIX)) continue;
      const roomId = key.slice(PASS_STORAGE_PREFIX.length);
      const token = (window.localStorage.getItem(key) || "").trim();
      if (roomId && PASS_TOKEN_RE.test(token)) result[roomId] = token;
    }
  } catch {
    /* localStorage 를 못 쓰면 메모리 값만 */
  }
  return result;
}

/**
 * 요청 헤더 `X-Garden-Pass` 에 실을 값 — 이 기기가 가진 모든 방의 토큰을 쉼표로 이어 붙입니다.
 * (방 목록처럼 어느 방 것인지 모르는 요청에서도 유효한 방만 보이게 하려고)
 */
export function passHeaderValue(): string {
  const tokens = Object.values(loadAllPassTokens());
  return Array.from(new Set(tokens)).join(",");
}
