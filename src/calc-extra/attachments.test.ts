import { describe, expect, it } from "vitest";
import { attachmentKind, formatFileSize, guessMime } from "./attachments";

describe("시크릿 가든 첨부 — 파일 종류 판별·용량 표시", () => {
  it("MIME 이 비어 있으면 확장자로 사진·음악을 알아본다", () => {
    expect(guessMime("", "노래.mp3")).toBe("audio/mpeg");
    expect(guessMime("", "demo.M4A")).toBe("audio/mp4");
    expect(guessMime("", "sound.flac")).toBe("audio/flac");
    expect(guessMime("", "voice.ogg")).toBe("audio/ogg");
    expect(guessMime("", "photo.JPG")).toBe("image/jpeg");
    expect(guessMime("", "mystery.bin")).toBe("application/octet-stream");
    // 브라우저가 준 MIME 이 있으면 그대로 믿는다
    expect(guessMime("image/png", "x.bin")).toBe("image/png");
  });

  it("사진·음악·일반 파일을 구분한다", () => {
    expect(attachmentKind("image/png", "a.png")).toBe("image");
    expect(attachmentKind("", "a.webp")).toBe("image");
    expect(attachmentKind("audio/mpeg", "a")).toBe("audio");
    expect(attachmentKind("", "a.wav")).toBe("audio");
    expect(attachmentKind("application/pdf", "a.pdf")).toBe("file");
    expect(attachmentKind("", "a.hwp")).toBe("file");
    expect(attachmentKind("application/octet-stream", "a")).toBe("file");
  });

  it("용량을 사람이 읽기 좋게 표시한다", () => {
    expect(formatFileSize(0)).toBe("0B");
    expect(formatFileSize(1023)).toBe("1023B");
    expect(formatFileSize(1024)).toBe("1.0KB");
    expect(formatFileSize(3_200_000)).toBe("3.1MB");
    expect(formatFileSize(-5)).toBe("0B");
  });
});
