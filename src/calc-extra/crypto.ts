/**
 * 종단간 암호화(E2EE) — Web Crypto API.
 *
 * - 암호화 키: '방 이름 + 비밀번호' → PBKDF2(HMAC-SHA256) → AES-GCM 256비트(추출 불가).
 * - 인증 해시(auth_hash): 같은 비밀번호에서 **다른 용도(salt)** 로 따로 파생한 16진수.
 *   서버에는 이 값만 보내므로 서버는 비밀번호·암호화 키를 알 수 없습니다.
 * - 메시지 본문 { nickname, text } 는 보내기 직전에만 이 기기에서 AES-GCM 으로 암호화되고,
 *   서버에는 ciphertext 와 iv(무작위 12바이트)만 갑니다.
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

export interface DecryptedMessage {
  nickname: string;
  text: string;
}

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

/** { nickname, text } 를 무작위 IV 로 암호화합니다. */
export async function encryptMessage(
  key: CryptoKey,
  data: { nickname: string; text: string },
): Promise<EncryptedMessage> {
  const subtle = getSubtle();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = encoder.encode(JSON.stringify({ nickname: data.nickname, text: data.text }));
  const encrypted = await subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
  return {
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    iv: bytesToBase64(iv),
  };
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
    if (!text) return null;
    return { nickname, text };
  } catch {
    return null;
  }
}
