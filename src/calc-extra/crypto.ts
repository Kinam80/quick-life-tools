/**
 * 종단간 암호화(E2EE) — Web Crypto API.
 *
 * - 암호화 키: '방 이름 + 비밀번호' → PBKDF2(HMAC-SHA256) → AES-GCM 256비트(추출 불가).
 * - 인증 해시(auth_hash): 같은 비밀번호에서 **다른 용도(salt)** 로 따로 파생한 16진수.
 *   서버에는 이 값만 보내므로 서버는 비밀번호·암호화 키를 알 수 없습니다.
 * - 메시지 본문 { nickname, text } (첨부가 있으면 attachment 메타 포함) 는 보내기 직전에만
 *   이 기기에서 AES-GCM 으로 암호화되고, 서버에는 ciphertext 와 iv(무작위 12바이트)만 갑니다.
 * - 첨부 파일: 원본 바이트를 같은 방 키·무작위 IV 로 AES-GCM 암호화해 암호문 블롭만 서버에
 *   올립니다. 파일 이름·종류(MIME)·크기·IV 는 메시지 암호문 안에만 들어갑니다.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const PBKDF2_ITERATIONS = 120_000;
const KEY_SALT_PREFIX = "secret-garden:v1:key:";
const AUTH_SALT_PREFIX = "secret-garden:v1:auth:";

export interface RoomKeys {
  key: CryptoKey;
  authHash: string;
}

export interface EncryptedMessage {
  ciphertext: string;
  iv: string;
}

/** 메시지 암호문 안에 들어가는 첨부 메타 — 파일 이름·종류·원본 크기·IV */
export interface AttachmentMeta {
  fileId: string;
  name: string;
  mime: string;
  size: number;
  iv: string;
}

export interface MessageInput {
  nickname: string;
  text: string;
  attachment?: AttachmentMeta;
}

export interface DecryptedMessage {
  nickname: string;
  text: string;
  /** 암호문 안에 첨부 메타가 있을 때만 포함(옛 메시지는 이 키가 없음) */
  attachment?: AttachmentMeta;
}

/** 암호화된 파일 블롭(원본 + 16바이트 인증 태그) */
export interface EncryptedFile {
  data: Uint8Array<ArrayBuffer>;
  iv: string;
}

/** 서버가 만든 파일 식별자(16진수) — 경로 탈출을 막기 위해 엄격히 검사 */
const FILE_ID_RE = /^[0-9a-f]{16,64}$/;
const MAX_ATTACHMENT_NAME = 120;
const MAX_MIME_CHARS = 100;

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("이 브라우저에서는 암호화를 사용할 수 없어요.");
  }
  return subtle;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function deriveBits(password: string, roomId: string, saltPrefix: string): Promise<ArrayBuffer> {
  const subtle = getSubtle();
  const baseKey = await subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const salt = encoder.encode(`${saltPrefix}${roomId}`);
  return subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    baseKey,
    256,
  );
}

/** 방 이름과 비밀번호로 AES-GCM 키(암호화용)와 인증 해시(서버 인증용)를 파생합니다. */
export async function deriveRoomKeys(roomId: string, password: string): Promise<RoomKeys> {
  const subtle = getSubtle();
  const keyBits = await deriveBits(password, roomId, KEY_SALT_PREFIX);
  const key = await subtle.importKey("raw", keyBits, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
  const authBits = await deriveBits(password, roomId, AUTH_SALT_PREFIX);
  return { key, authHash: toHex(authBits) };
}

/** { nickname, text, attachment? } 를 무작위 IV 로 암호화합니다. */
export async function encryptMessage(
  key: CryptoKey,
  data: MessageInput,
): Promise<EncryptedMessage> {
  const subtle = getSubtle();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const payload: Record<string, unknown> = { nickname: data.nickname, text: data.text };
  if (data.attachment) {
    payload.attachment = {
      file_id: data.attachment.fileId,
      name: data.attachment.name.trim().slice(0, MAX_ATTACHMENT_NAME) || "파일",
      mime: (data.attachment.mime || "application/octet-stream").slice(0, MAX_MIME_CHARS),
      size: Math.max(0, Math.floor(data.attachment.size)),
      iv: data.attachment.iv,
    };
  }
  const plain = encoder.encode(JSON.stringify(payload));
  const encrypted = await subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
  return {
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    iv: bytesToBase64(iv),
  };
}

function parseAttachment(raw: unknown): AttachmentMeta | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const record = raw as Record<string, unknown>;
  const fileId = typeof record.file_id === "string" ? record.file_id.trim().toLowerCase() : "";
  const name = typeof record.name === "string" ? record.name.trim().slice(0, MAX_ATTACHMENT_NAME) : "";
  const mime = typeof record.mime === "string" ? record.mime.trim().slice(0, MAX_MIME_CHARS) : "";
  const size = typeof record.size === "number" && Number.isFinite(record.size) ? Math.floor(record.size) : -1;
  const iv = typeof record.iv === "string" ? record.iv.trim() : "";
  if (!FILE_ID_RE.test(fileId) || !name || size < 0 || !iv) return undefined;
  return { fileId, name, mime: mime || "application/octet-stream", size, iv };
}

/** 암호문을 복호화합니다. 키가 다르거나 깨진 메시지면 null. */
export async function decryptMessage(
  key: CryptoKey,
  ciphertext: string,
  iv: string,
): Promise<DecryptedMessage | null> {
  try {
    const subtle = getSubtle();
    const plain = await subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(iv) },
      key,
      base64ToBytes(ciphertext),
    );
    const parsed = JSON.parse(decoder.decode(plain)) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    const nickname = typeof record.nickname === "string" ? record.nickname : "";
    const text = typeof record.text === "string" ? record.text : "";
    const attachment = parseAttachment(record.attachment);
    // 첨부만 있는 메시지도 허용합니다(사진·음악·파일 전송).
    if (!text && !attachment) return null;
    if (!attachment) return { nickname, text };
    return { nickname, text, attachment };
  } catch {
    return null;
  }
}

/** 파일(원본 바이트)을 방 키로 AES-GCM 암호화합니다. */
export async function encryptFile(
  key: CryptoKey,
  data: Uint8Array<ArrayBuffer>,
): Promise<EncryptedFile> {
  const subtle = getSubtle();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  return { data: new Uint8Array(encrypted), iv: bytesToBase64(iv) };
}

/** 암호문 블롭을 방 키로 복호화합니다. 키가 다르거나 손상되었으면 null. */
export async function decryptFile(
  key: CryptoKey,
  data: Uint8Array<ArrayBuffer>,
  iv: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const subtle = getSubtle();
    const plain = await subtle.decrypt({ name: "AES-GCM", iv: base64ToBytes(iv) }, key, data);
    return new Uint8Array(plain);
  } catch {
    return null;
  }
}
