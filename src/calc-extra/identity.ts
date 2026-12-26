/**
 * 시크릿 가든 — '나'와 '상대'를 구분하는 기기 식별자 · 별칭 도우미.
 *
 * 예전에는 방에 들어올 때마다 `newClientId()` 로 새 무작위 client_id 를 만들어 보내서,
 * 나갔다 다시 들어오면 내가 보낸 옛 메시지의 client_id 와 달라 전부 '상대'로 보였습니다.
 * 그리고 별칭을 비워 두면 누구나 똑같이 "게스트" 라서 서로를 구분할 수 없었습니다.
 *
 * 이제는 브라우저(localStorage)에 한 번 만들어 둔 기기 식별자를 계속 쓰고,
 * 별칭을 비워 두면 그 식별자에서 나온 기기 고정 별칭(예: "게스트 7F3A")을 씁니다.
 * 메시지 형식(암호문 안의 {nickname, text})과 서버 API 는 그대로입니다.
 */

export const DEVICE_ID_STORAGE_KEY = "garden:device-id";
export const NICKNAME_STORAGE_KEY = "garden:last-nickname";
export const NICKNAME_MAX = 20;
/** 예전 기본 별칭 — 사용자가 직접 고른 별칭이 아니므로 기기 자동 별칭으로 옮깁니다. */
export const LEGACY_DEFAULT_NICKNAME = "게스트";
const MINE_OVERRIDES_PREFIX = "garden:mine-overrides:";
const MAX_MINE_OVERRIDES = 500;

/** 서버의 client_id 검사(^[A-Za-z0-9_-]{8,64}$)와 같은 규칙 */
const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

let memoryDeviceId = "";

/** 기기 식별자가 필요할 때 쓰는 무작위 값(서버 client_id 규칙에 맞는 36자 UUID 등). */
export function createRandomId(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  let result = "c-";
  for (let index = 0; index < 24; index += 1) {
    result += Math.floor(Math.random() * 16).toString(16);
  }
  return result;
}

/**
 * 이 브라우저(기기)의 고정 익명 식별자.
 * 한 번 만들면 localStorage 에 남아 재입장·재방문에도 같은 값이라,
 * 내가 보낸 메시지가 다시 들어와도 '나'로 남습니다.
 * localStorage 를 쓸 수 없으면 이번 화면에서만 쓰는 임시 값을 씁니다.
 */
export function getDeviceId(): string {
  try {
    const saved = (window.localStorage.getItem(DEVICE_ID_STORAGE_KEY) || "").trim();
    if (ID_PATTERN.test(saved)) return saved;
    const created = createRandomId();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    if (!memoryDeviceId) memoryDeviceId = createRandomId();
    return memoryDeviceId;
  }
}

/** 테스트용 — localStorage 를 못 쓸 때 쓰는 임시 식별자를 비웁니다. */
export function resetMemoryDeviceId(): void {
  memoryDeviceId = "";
}

/** 식별자에서 사람이 읽을 4글자 꼬리표를 만듭니다. (예: 7F3A) */
export function senderCode(senderId: string): string {
  const alnum = senderId.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return (alnum.slice(-4) || "0000").padStart(4, "0");
}

/** 별칭을 비워 두었을 때 쓰는 이 기기 고정 별칭 (예: "게스트 7F3A"). */
export function autoNicknameFor(deviceId: string): string {
  return `${LEGACY_DEFAULT_NICKNAME} ${senderCode(deviceId)}`;
}

/** 사용자가 적은 별칭이 없거나 예전 기본값("게스트")이면 기기 고정 별칭을 씁니다. */
export function effectiveNickname(input: string, deviceId: string): string {
  const cleaned = input.trim().slice(0, NICKNAME_MAX);
  if (!cleaned || cleaned === LEGACY_DEFAULT_NICKNAME) return autoNicknameFor(deviceId);
  return cleaned;
}

/** 암호문 안에 '게스트'·'익명' 처럼 누가 보냈는지 알 수 없는 이름만 있던 옛 메시지인지. */
export function isGenericNickname(nickname: string): boolean {
  const value = nickname.trim();
  return !value || value === LEGACY_DEFAULT_NICKNAME || value === "익명";
}

/**
 * 상대 메시지에 붙일 표시 이름.
 * 옛 '게스트' 메시지는 보낸 사람 id 꼬리표를 붙여("게스트 · 7F3A") 서로 다르게 보이게 합니다.
 */
export function senderLabel(nickname: string, clientId: string): string {
  const trimmed = nickname.trim();
  if (isGenericNickname(trimmed)) {
    const base = trimmed === "익명" ? "익명" : LEGACY_DEFAULT_NICKNAME;
    return `${base} · ${senderCode(clientId)}`;
  }
  return trimmed.slice(0, NICKNAME_MAX);
}

/** 보낸 사람 id 마다 늘 같은 색 — 상대 말풍선 왼쪽 선과 이름에 씁니다. */
export function senderColor(senderId: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < senderId.length; index += 1) {
    hash ^= senderId.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const hue = hash % 360;
  return `hsl(${hue} 62% 68%)`;
}

/** 직전에 사용자가 직접 정한 별칭 — 자동 별칭(게스트·예전 기본값)은 저장하지 않습니다. */
export function loadSavedNickname(): string {
  try {
    const value = (window.localStorage.getItem(NICKNAME_STORAGE_KEY) || "")
      .trim()
      .slice(0, NICKNAME_MAX);
    if (!value || value === LEGACY_DEFAULT_NICKNAME) {
      // 예전 기본값 "게스트" 가 저장돼 있으면 지워서 기기 자동 별칭을 쓰게 합니다.
      if (value === LEGACY_DEFAULT_NICKNAME) {
        window.localStorage.removeItem(NICKNAME_STORAGE_KEY);
      }
      return "";
    }
    return value;
  } catch {
    return "";
  }
}

export function saveNickname(value: string): void {
  const cleaned = value.trim().slice(0, NICKNAME_MAX);
  if (!cleaned || cleaned === LEGACY_DEFAULT_NICKNAME) return;
  try {
    window.localStorage.setItem(NICKNAME_STORAGE_KEY, cleaned);
  } catch {
    /* 저장소를 쓸 수 없으면 이번 대화에서만 씁니다 */
  }
}

/** 이 기기에서 "내 글로 표시" 한 옛 메시지 id 목록(방별·이 브라우저에만). */
export function loadMineOverrides(roomId: string): string[] {
  try {
    const raw = window.localStorage.getItem(`${MINE_OVERRIDES_PREFIX}${roomId}`);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string").slice(-MAX_MINE_OVERRIDES);
  } catch {
    return [];
  }
}

export function saveMineOverrides(roomId: string, ids: Iterable<string>): void {
  const list = Array.from(ids).slice(-MAX_MINE_OVERRIDES);
  try {
    if (list.length === 0) {
      window.localStorage.removeItem(`${MINE_OVERRIDES_PREFIX}${roomId}`);
    } else {
      window.localStorage.setItem(`${MINE_OVERRIDES_PREFIX}${roomId}`, JSON.stringify(list));
    }
  } catch {
    /* 저장소를 쓸 수 없으면 이번 화면에서만 */
  }
}
