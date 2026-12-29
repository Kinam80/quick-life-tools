/**
 * 시크릿 가든 백엔드(https://api.hancum.com/api/secret/*) 호출 도우미.
 * 서버에는 auth_hash(인증 해시)와 암호문만 보내고 비밀번호·평문은 보내지 않습니다.
 */

import { createRandomId } from "./identity";
import { PASS_HEADER, loadPassToken, passHeaderValue } from "./pass";

export const SECRET_API_BASE: string =
  ((import.meta.env.VITE_SECRET_API_BASE as string | undefined) ?? "").trim().replace(/\/+$/, "") ||
  "https://api.hancum.com";

export interface RoomInfo {
  room_id: string;
  signal: string;
  ttl_hours: number;
  /** 출입증(기기 인증) 잠금이 켜져 있는 방인지 — 예전 응답에는 없을 수 있어 선택값 */
  pass_required?: boolean;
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
  /** 이 메시지까지 읽은 참여자 client_id 목록 — 서버가 조회할 때 계산해 붙입니다. */
  read_by?: string[];
}

export interface ReadCursor {
  last_read_id: string;
  last_read_at: number;
  updated_at?: number;
}

/** 첨부 파일 한 개의 상한(원본 기준) — 서버 MAX_FILE_BYTES 와 같은 값 */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export interface UploadedFile {
  file_id: string;
  size: number;
  created_at: number;
}

/** 읽음 상태 — 참여자별 커서(reads)와 메시지별 읽은 사람(read_by). */
export interface ReadState {
  reads: Record<string, ReadCursor>;
  read_by: Record<string, string[]>;
}

/** 허용된 기기 한 대(토큰 해시는 서버가 절대 보내지 않음) */
export interface GardenPassDevice {
  device_id: string;
  created_at: number;
  created_at_iso: string;
  last_seen_at: number;
  last_seen_at_iso: string;
  current: boolean;
}

/** 방의 출입증 상태 — 허용 기기 목록·사용 가능한 초대 코드 */
export interface GardenPassStatus {
  required: boolean;
  devices: GardenPassDevice[];
  open_invites: { expires_at: number; expires_at_iso: string }[];
  max_devices: number;
}

export interface CreatedInvite {
  code: string;
  ttl_hours: number;
  expires_at: number;
  expires_at_iso: string;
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
    response = await fetch(`${SECRET_API_BASE}${path}`, withPassHeader(init));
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

/**
 * 이 기기의 출입증 토큰이 있으면 모든 요청에 `X-Garden-Pass` 헤더로 붙인다.
 * (출입증 잠금이 켜진 방은 이 토큰이 있어야 목록에 보이고 접근이 허용된다)
 */
function withPassHeader(init?: RequestInit): RequestInit {
  const value = passHeaderValue();
  if (!value) return init ?? {};
  const headers = new Headers(init?.headers ?? undefined);
  headers.set(PASS_HEADER, value);
  return { ...(init ?? {}), headers };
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
  passToken: string = "",
): Promise<{ ok: boolean; room: RoomInfo }> {
  return request(
    "/api/secret/rooms/join",
    jsonInit("POST", { room_id: roomId, auth_hash: authHash, pass_token: passToken }),
  );
}

export function fetchMessages(
  roomId: string,
  authHash: string,
): Promise<{
  ok: boolean;
  room: RoomInfo;
  messages: OpaqueMessage[];
  reads?: Record<string, ReadCursor>;
}> {
  const query = `auth_hash=${encodeURIComponent(authHash)}`;
  return request(
    `/api/secret/rooms/${encodeURIComponent(roomId)}/messages?${query}`,
  );
}

/**
 * 이 참여자(client_id)가 ``messageId`` 까지 읽었다고 서버에 기록합니다.
 * 서버는 방 접속자 모두에게 ``read`` 이벤트로 새 읽음 상태를 알려 줍니다.
 */
export function markRead(
  roomId: string,
  payload: { auth_hash: string; client_id: string; message_id: string },
): Promise<{ ok: boolean } & ReadState> {
  return request(
    `/api/secret/rooms/${encodeURIComponent(roomId)}/read`,
    jsonInit("POST", payload),
  );
}

export function postMessage(
  roomId: string,
  payload: {
    auth_hash: string;
    ciphertext: string;
    iv: string;
    client_id: string;
    /** 첨부 메시지일 때 — 먼저 올린 암호문 블롭의 file_id */
    attachment_file_id?: string;
  },
): Promise<{ ok: boolean; message: OpaqueMessage }> {
  return request(`/api/secret/rooms/${encodeURIComponent(roomId)}/messages`, jsonInit("POST", payload));
}

/**
 * 암호화된 첨부 파일 블롭을 올립니다(application/octet-stream).
 * XHR 을 쓰는 이유: 25MB 음악 파일도 전송 진행률(onProgress 0~1)을 보여 주기 위해서.
 */
export function uploadFile(
  roomId: string,
  authHash: string,
  data: Uint8Array<ArrayBuffer>,
  options?: { onProgress?: (ratio: number) => void; signal?: AbortSignal },
): Promise<UploadedFile> {
  return new Promise((resolve, reject) => {
    if (options?.signal?.aborted) {
      reject(new SecretApiError("aborted", 0, "전송을 취소했어요."));
      return;
    }
    const xhr = new XMLHttpRequest();
    const query = `auth_hash=${encodeURIComponent(authHash)}`;
    xhr.open("POST", `${SECRET_API_BASE}/api/secret/rooms/${encodeURIComponent(roomId)}/files?${query}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    const pass = passHeaderValue();
    if (pass) xhr.setRequestHeader(PASS_HEADER, pass);
    xhr.responseType = "text";
    if (xhr.upload && options?.onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          options.onProgress?.(Math.min(1, event.loaded / event.total));
        }
      };
    }
    const onAbort = () => {
      try {
        xhr.abort();
      } catch {
        /* 이미 끝남 */
      }
    };
    options?.signal?.addEventListener("abort", onAbort, { once: true });
    const cleanup = () => options?.signal?.removeEventListener("abort", onAbort);
    xhr.onerror = () => {
      cleanup();
      reject(new SecretApiError("network", 0, "서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요."));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new SecretApiError("aborted", 0, "전송을 취소했어요."));
    };
    xhr.onload = () => {
      cleanup();
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        body = null;
      }
      const record = (body ?? {}) as { ok?: unknown; error?: unknown; detail?: unknown; file?: UploadedFile };
      if (xhr.status >= 200 && xhr.status < 300 && record.ok && record.file) {
        resolve(record.file);
        return;
      }
      reject(
        new SecretApiError(
          String(record.error || "http_error"),
          xhr.status,
          String(record.detail || "파일을 보내지 못했어요."),
        ),
      );
    };
    xhr.send(new Blob([data], { type: "application/octet-stream" }));
  });
}

/** 암호화된 첨부 블롭을 내려받습니다(암호문 그대로 — 브라우저에서 복호화). */
export async function fetchFile(
  roomId: string,
  fileId: string,
  authHash: string,
): Promise<Uint8Array<ArrayBuffer>> {
  let response: Response;
  try {
    const query = `auth_hash=${encodeURIComponent(authHash)}`;
    response = await fetch(
      `${SECRET_API_BASE}/api/secret/rooms/${encodeURIComponent(roomId)}/files/${encodeURIComponent(fileId)}?${query}`,
      withPassHeader({ cache: "no-store" }),
    );
  } catch {
    throw new SecretApiError("network", 0, "서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
  if (!response.ok) {
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const detail = (body ?? {}) as { error?: unknown; detail?: unknown };
    throw new SecretApiError(
      String(detail.error || "http_error"),
      response.status,
      String(detail.detail || "파일을 받지 못했어요."),
    );
  }
  return new Uint8Array(await response.arrayBuffer());
}

/** 메시지에 붙이지 못한(전송 실패로 남은) 첨부 블롭을 서버에서 지웁니다. */
export function deleteFile(
  roomId: string,
  authHash: string,
  fileId: string,
): Promise<{ ok: boolean; deleted: boolean }> {
  const query = `auth_hash=${encodeURIComponent(authHash)}`;
  return request(
    `/api/secret/rooms/${encodeURIComponent(roomId)}/files/${encodeURIComponent(fileId)}?${query}`,
    { method: "DELETE" },
  );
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
  const passToken = loadPassToken(roomId);
  const pass = passToken ? `&pass_token=${encodeURIComponent(passToken)}` : "";
  const query = `auth_hash=${encodeURIComponent(authHash)}&client_id=${encodeURIComponent(clientId)}${pass}`;
  return `${base}/api/secret/ws/${encodeURIComponent(roomId)}?${query}`;
}

// --------------------------------------------------------------- 출입증(기기 인증)
/** 이 기기를 출입증 기기로 등록하고 방 잠금을 켭니다(잠금이 꺼진 방에서만 비밀번호만으로 가능). */
export function enablePass(
  roomId: string,
  input: { authHash: string; clientId: string; token: string },
): Promise<{ ok: boolean; room: RoomInfo; pass: GardenPassStatus }> {
  return request(
    `/api/secret/rooms/${encodeURIComponent(roomId)}/pass/enable`,
    jsonInit("POST", {
      auth_hash: input.authHash,
      client_id: input.clientId,
      token: input.token,
    }),
  );
}

/** 방의 출입증 상태(허용 기기 목록) — 잠긴 방은 출입증 토큰이 있어야 보입니다. */
export function fetchPassStatus(
  roomId: string,
  authHash: string,
  clientId: string,
): Promise<{ ok: boolean; pass: GardenPassStatus }> {
  const query = `auth_hash=${encodeURIComponent(authHash)}&client_id=${encodeURIComponent(clientId)}`;
  return request(`/api/secret/rooms/${encodeURIComponent(roomId)}/pass?${query}`, {
    cache: "no-store",
  });
}

/** 허용된 기기가 1회용 초대 코드를 발급합니다(유효 시간 1~168시간). */
export function createInvite(
  roomId: string,
  input: { authHash: string; clientId: string; ttlHours: number },
): Promise<{ ok: boolean } & CreatedInvite> {
  return request(
    `/api/secret/rooms/${encodeURIComponent(roomId)}/pass/invites`,
    jsonInit("POST", {
      auth_hash: input.authHash,
      client_id: input.clientId,
      ttl_hours: input.ttlHours,
    }),
  );
}

/** 1회용 초대 코드를 이 기기의 출입증 토큰으로 바꿉니다(코드는 한 번 쓰면 사라짐). */
export function redeemInvite(input: {
  code: string;
  clientId: string;
  token: string;
}): Promise<{ ok: boolean; room_id: string; room: RoomInfo }> {
  return request(
    "/api/secret/pass/redeem",
    jsonInit("POST", {
      code: input.code,
      client_id: input.clientId,
      token: input.token,
    }),
  );
}

/** 다른 기기의 출입증을 회수합니다(지금 쓰는 기기·마지막 기기는 회수 불가). */
export function revokePassDevice(
  roomId: string,
  input: { authHash: string; clientId: string; targetDeviceId: string },
): Promise<{ ok: boolean; pass: GardenPassStatus }> {
  return request(
    `/api/secret/rooms/${encodeURIComponent(roomId)}/pass/revoke`,
    jsonInit("POST", {
      auth_hash: input.authHash,
      client_id: input.clientId,
      target_device_id: input.targetDeviceId,
    }),
  );
}

/** (비상용) 허용된 기기가 방 잠금을 해제합니다. 등록 기기 목록은 남습니다. */
export function disablePass(
  roomId: string,
  input: { authHash: string; clientId: string },
): Promise<{ ok: boolean; room: RoomInfo; pass: GardenPassStatus }> {
  return request(
    `/api/secret/rooms/${encodeURIComponent(roomId)}/pass/disable`,
    jsonInit("POST", {
      auth_hash: input.authHash,
      client_id: input.clientId,
    }),
  );
}

/**
 * 무작위 익명 식별자 생성기.
 * 메시지에는 이제 브라우저에 저장된 기기 식별자(identity.getDeviceId)를 쓰고,
 * 이 함수는 기기 식별자를 처음 만들 때(또는 저장소를 못 쓸 때)만 쓰입니다.
 */
export function newClientId(): string {
  return createRandomId();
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
      withPassHeader(
        jsonInit("POST", {
          auth_hash: authHash,
          client_id: clientId,
          subscription: subscription.toJSON(),
        }),
      ),
    );
    return response.ok;
  } catch {
    return false;
  }
}
