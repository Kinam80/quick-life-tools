/**
 * 시크릿 가든 백엔드(https://api.hancum.com/api/secret/*) 호출 도우미.
 * 서버에는 auth_hash(인증 해시)와 암호문만 보내고 비밀번호·평문은 보내지 않습니다.
 */

export const SECRET_API_BASE: string =
  ((import.meta.env.VITE_SECRET_API_BASE as string | undefined) ?? "").trim().replace(/\/+$/, "") ||
  "https://api.hancum.com";

export interface RoomInfo {
  room_id: string;
  signal: string;
  ttl_hours: number;
  created_at: number;
  expires_at: number | null;
  created_at_iso: string;
  expires_at_iso: string | null;
}

export interface RoomSummary {
  room_id: string;
  ttl_hours: number;
  created_at: number;
  expires_at: number | null;
  created_at_iso: string;
  expires_at_iso: string | null;
}

export interface OpaqueMessage {
  id: string;
  ciphertext: string;
  iv: string;
  client_id: string;
  created_at: number;
}

export class SecretApiError extends Error {
  code: string;
  status: number;
  /** 사용자에게 그대로 보여 줄 한국어 안내 */
  detail: string;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = "SecretApiError";
    this.code = code;
    this.status = status;
    this.detail = message;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${SECRET_API_BASE}${path}`, init);
  } catch {
    throw new SecretApiError(
      "network",
      0,
      "서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.",
    );
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    const detail = (body ?? {}) as { error?: unknown; detail?: unknown };
    throw new SecretApiError(
      String(detail.error || "http_error"),
      response.status,
      String(detail.detail || "요청을 처리하지 못했어요."),
    );
  }
  return body as T;
}

function jsonInit(method: string, payload: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  };
}

/** 활성 방 목록(이름·생성/만료 시각만) — 입장 화면에서 방을 골라 클릭합니다. */
export function listRooms(): Promise<{ ok: boolean; rooms: RoomSummary[] }> {
  return request("/api/secret/rooms", { cache: "no-store" });
}

export function createRoom(input: {
  roomId: string;
  authHash: string;
  signal: string;
  ttlHours: number;
}): Promise<{ ok: boolean; room: RoomInfo }> {
  return request("/api/secret/rooms", {
    ...jsonInit("POST", {
      room_id: input.roomId,
      auth_hash: input.authHash,
      signal: input.signal,
      ttl_hours: input.ttlHours,
    }),
  });
}

export function joinRoom(
  roomId: string,
  authHash: string,
): Promise<{ ok: boolean; room: RoomInfo }> {
  return request("/api/secret/rooms/join", jsonInit("POST", { room_id: roomId, auth_hash: authHash }));
}

export function fetchMessages(
  roomId: string,
  authHash: string,
): Promise<{ ok: boolean; room: RoomInfo; messages: OpaqueMessage[] }> {
  const query = `auth_hash=${encodeURIComponent(authHash)}`;
  return request(
    `/api/secret/rooms/${encodeURIComponent(roomId)}/messages?${query}`,
  );
}

export function postMessage(
  roomId: string,
  payload: { auth_hash: string; ciphertext: string; iv: string; client_id: string },
): Promise<{ ok: boolean; message: OpaqueMessage }> {
  return request(`/api/secret/rooms/${encodeURIComponent(roomId)}/messages`, jsonInit("POST", payload));
}

export function deleteRoom(
  roomId: string,
  authHash: string,
): Promise<{ ok: boolean; deleted: boolean }> {
  const query = `auth_hash=${encodeURIComponent(authHash)}`;
  return request(`/api/secret/rooms/${encodeURIComponent(roomId)}?${query}`, { method: "DELETE" });
}

export function secretWsUrl(roomId: string, authHash: string, clientId: string): string {
  const base = SECRET_API_BASE.replace(/^http/i, "ws");
  const query = `auth_hash=${encodeURIComponent(authHash)}&client_id=${encodeURIComponent(clientId)}`;
  return `${base}/api/secret/ws/${encodeURIComponent(roomId)}?${query}`;
}

/** 탭(세션)마다 하나씩 만드는 익명 클라이언트 식별자 — 내 메시지 구분·푸시 제외에 씁니다. */
export function newClientId(): string {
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

function urlBase64ToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/**
 * 첫 방 입장 시 알림 권한을 요청하고, 허용되면 VAPID 공개키를 받아
 * 브라우저 푸시 구독을 만들어 이 방에 등록합니다. (실패해도 채팅은 그대로 동작)
 */
export async function subscribeToPush(
  roomId: string,
  authHash: string,
  clientId: string,
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!("Notification" in window)) return false;
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return false;
  try {
    let permission: NotificationPermission =
      Notification.permission === "granted" ? "granted" : "default";
    if (permission !== "granted") {
      permission = await Notification.requestPermission();
    }
    if (permission !== "granted") return false;

    const registration = await navigator.serviceWorker.ready;
    const keyResponse = await fetch(`${SECRET_API_BASE}/api/secret/vapid-public-key`);
    if (!keyResponse.ok) return false;
    const keyBody = (await keyResponse.json()) as { public_key?: unknown };
    const publicKey = String(keyBody.public_key || "").trim();
    if (!publicKey) return false;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToBytes(publicKey) as unknown as BufferSource,
      });
    }
    const response = await fetch(
      `${SECRET_API_BASE}/api/secret/rooms/${encodeURIComponent(roomId)}/push-subscribe`,
      jsonInit("POST", {
        auth_hash: authHash,
        client_id: clientId,
        subscription: subscription.toJSON(),
      }),
    );
    return response.ok;
  } catch {
    return false;
  }
}
