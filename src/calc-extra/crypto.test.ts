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

  it("첨부 파일 바이트를 방 키로 AES-GCM 암호화하고 같은 키로만 복호화한다", async () => {
    const { decryptFile, deriveRoomKeys, encryptFile } = await import("./crypto");
    const alice = await deriveRoomKeys("비밀정원", "1234");
    const bob = await deriveRoomKeys("비밀정원", "1234");
    const stranger = await deriveRoomKeys("비밀정원", "9999");
    const original = new Uint8Array([0, 1, 2, 3, 250, 251, 252, 253]);
    const encrypted = await encryptFile(alice.key, original);
    // AES-GCM: 암호문 = 원본 + 16바이트 인증 태그, IV 는 매번 새 무작위 값
    expect(encrypted.data.length).toBe(original.length + 16);
    expect(Array.from(encrypted.data.slice(0, original.length))).not.toEqual(Array.from(original));
    expect(encrypted.iv).toBeTruthy();

    const decrypted = await decryptFile(bob.key, encrypted.data, encrypted.iv);
    expect(decrypted && Array.from(decrypted)).toEqual(Array.from(original));
    expect(await decryptFile(stranger.key, encrypted.data, encrypted.iv)).toBeNull();

    // 한 바이트라도 변조되면 복호화되지 않는다(인증 태그)
    const tampered = new Uint8Array(encrypted.data);
    tampered[0] ^= 0xff;
    expect(await decryptFile(bob.key, tampered, encrypted.iv)).toBeNull();
  });

  it("첨부 메타가 있는 메시지는 본문 없이도 암호화·복호화되고 이름·종류·크기·IV 가 그대로 돌아온다", async () => {
    const { decryptMessage, deriveRoomKeys, encryptMessage } = await import("./crypto");
    const keys = await deriveRoomKeys("비밀정원", "1234");
    const attachment = {
      fileId: "a".repeat(32),
      name: "봄날의 노래.mp3",
      mime: "audio/mpeg",
      size: 3_200_000,
      iv: "aXYtaXYtaXYtaXYt",
    };
    const encrypted = await encryptMessage(keys.key, {
      nickname: "기남",
      text: "",
      attachment,
    });
    // 파일 이름·종류는 암호문에 평문으로 남지 않는다
    expect(encrypted.ciphertext).not.toContain("봄날");
    expect(atob(encrypted.ciphertext)).not.toContain("audio");

    const opened = await decryptMessage(keys.key, encrypted.ciphertext, encrypted.iv);
    expect(opened).toEqual({ nickname: "기남", text: "", attachment });
  });

  it("첨부 메타가 깨져 있으면 첨부는 없는 것으로 보고, 본문도 비면 메시지를 버린다", async () => {
    const { bytesToBase64, decryptMessage, deriveRoomKeys } = await import("./crypto");
    const keys = await deriveRoomKeys("비밀정원", "1234");
    const encoder = new TextEncoder();
    const seal = async (payload: unknown) => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        keys.key,
        encoder.encode(JSON.stringify(payload)),
      );
      return { ciphertext: bytesToBase64(new Uint8Array(encrypted)), iv: bytesToBase64(iv) };
    };
    const brokenAttachment = { file_id: "../../secret_garden.json", name: "x", mime: "x", size: 1, iv: "abc" };

    // 첨부만 있고 메타가 잘못됐으면 null
    const onlyBroken = await seal({ nickname: "a", text: "", attachment: brokenAttachment });
    expect(await decryptMessage(keys.key, onlyBroken.ciphertext, onlyBroken.iv)).toBeNull();

    // 본문이 있으면 첨부만 버리고 본문은 그대로 살린다(옛 메시지처럼)
    const withText = await seal({ nickname: "a", text: "본문만 남는다", attachment: brokenAttachment });
    expect(await decryptMessage(keys.key, withText.ciphertext, withText.iv)).toEqual({
      nickname: "a",
      text: "본문만 남는다",
    });
  });
});
