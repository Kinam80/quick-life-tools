import { describe, expect, it } from "vitest";

describe("시크릿 가든 E2EE (Web Crypto)", () => {
  it("방 이름+비밀번호로 AES-GCM 키와 별도의 인증 해시를 파생한다", async () => {
    const { deriveRoomKeys } = await import("./crypto");
    const keys = await deriveRoomKeys("비밀정원", "1234");
    expect(keys.authHash).toMatch(/^[0-9a-f]{64}$/);
    // 키는 추출할 수 없어 raw 로 내보낼 수 없다
    expect(keys.key.extractable).toBe(false);
    expect(keys.key.algorithm.name).toBe("AES-GCM");
    expect((keys.key.algorithm as AesKeyAlgorithm).length).toBe(256);

    // 같은 입력 → 같은 키·해시 (다른 기기에서도 입장 가능)
    const again = await deriveRoomKeys("비밀정원", "1234");
    expect(again.authHash).toBe(keys.authHash);

    // 비밀번호나 방 이름이 다르면 해시도 달라진다
    expect((await deriveRoomKeys("비밀정원", "1235")).authHash).not.toBe(keys.authHash);
    expect((await deriveRoomKeys("다른방", "1234")).authHash).not.toBe(keys.authHash);
  });

  it("암호문은 {nickname, text} 를 담고 같은 키로만 풀린다", async () => {
    const { decryptMessage, deriveRoomKeys, encryptMessage } = await import("./crypto");
    const alice = await deriveRoomKeys("비밀정원", "1234");
    const bob = await deriveRoomKeys("비밀정원", "1234");
    const stranger = await deriveRoomKeys("비밀정원", "9999");

    const encrypted = await encryptMessage(alice.key, { nickname: "기남", text: "오늘 저녁 7시" });
    expect(encrypted.iv).toBeTruthy();
    expect(encrypted.ciphertext).toBeTruthy();
    // 암호문에는 평문이 들어 있지 않다
    expect(encrypted.ciphertext).not.toContain("오늘");
    expect(encrypted.iv).not.toContain("오늘");

    expect(await decryptMessage(bob.key, encrypted.ciphertext, encrypted.iv)).toEqual({
      nickname: "기남",
      text: "오늘 저녁 7시",
    });
    // 다른 비밀번호로 파생한 키로는 풀리지 않는다
    expect(await decryptMessage(stranger.key, encrypted.ciphertext, encrypted.iv)).toBeNull();
  });

  it("같은 내용을 두 번 암호화해도 매번 다른 IV·암호문이 나온다", async () => {
    const { deriveRoomKeys, encryptMessage } = await import("./crypto");
    const keys = await deriveRoomKeys("방", "pw");
    const first = await encryptMessage(keys.key, { nickname: "a", text: "같은 말" });
    const second = await encryptMessage(keys.key, { nickname: "a", text: "같은 말" });
    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });

  it("인증 해시는 암호화 키와 다른 값이다 (서버가 키를 유추할 수 없음)", async () => {
    const { deriveRoomKeys } = await import("./crypto");
    const keys = await deriveRoomKeys("방", "pw");
    const raw = await globalThis.crypto.subtle.exportKey("raw", keys.key).catch(() => null);
    expect(raw).toBeNull(); // 추출 불가 키
    expect(keys.authHash).not.toContain("pw");
  });
});
