import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { heic2anyMock } = vi.hoisted(() => ({ heic2anyMock: vi.fn() }));
vi.mock("heic2any", () => ({ default: heic2anyMock }));

import {
  HEIC_JPEG_QUALITY,
  convertHeicToJpeg,
  isHeic,
  jpegNameFor,
} from "./heic";

describe("HEIC/HEIF 감지(isHeic)", () => {
  it("확장자 .heic · .heif 를 대소문자 구분 없이 잡는다", () => {
    expect(isHeic("", "20261229_110626.heic")).toBe(true);
    expect(isHeic("", "IMG_0001.HEIC")).toBe(true);
    expect(isHeic("application/octet-stream", "photo.HeiF")).toBe(true);
  });

  it("MIME image/heic · image/heif 계열을 잡는다(확장자가 없거나 달라도)", () => {
    expect(isHeic("image/heic", "photo")).toBe(true);
    expect(isHeic("image/heif", "photo.bin")).toBe(true);
    expect(isHeic(" IMAGE/HEIC ", "x.jpg")).toBe(true);
    expect(isHeic("image/heic-sequence", "burst")).toBe(true);
    expect(isHeic("image/heif-sequence", "burst")).toBe(true);
  });

  it("일반 JPEG·PNG·빈 값은 HEIC 가 아니다", () => {
    expect(isHeic("image/jpeg", "photo.jpg")).toBe(false);
    expect(isHeic("image/png", "shot.png")).toBe(false);
    expect(isHeic("", "note.heic.txt")).toBe(false);
    expect(isHeic("", "")).toBe(false);
    expect(isHeic("image/jpeg", "fake.heic")).toBe(true); // 확장자가 heic 면 HEIC 로 본다
  });
});

describe("JPEG 파일 이름(jpegNameFor)", () => {
  it("확장자를 .jpg 로 바꾸고 나머지는 그대로 둔다", () => {
    expect(jpegNameFor("20261229_110626.heic")).toBe("20261229_110626.jpg");
    expect(jpegNameFor("IMG_1.HEIF")).toBe("IMG_1.jpg");
  });

  it("확장자가 없거나 다르면 이름 뒤에 .jpg 를 붙인다", () => {
    expect(jpegNameFor("photo")).toBe("photo.jpg");
    expect(jpegNameFor("photo.png")).toBe("photo.png.jpg");
    expect(jpegNameFor("")).toBe("photo.jpg");
  });
});

describe("HEIC → JPEG 변환(convertHeicToJpeg)", () => {
  beforeEach(() => {
    heic2anyMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("동적 import 한 heic2any 로 JPEG(품질 0.9)을 만들고 이름·MIME 을 .jpg/image/jpeg 로 바꾼다", async () => {
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    heic2anyMock.mockResolvedValueOnce(new Blob([jpegBytes], { type: "image/jpeg" }));

    const source = new Blob([new Uint8Array([1, 2, 3])], { type: "image/heic" });
    const result = await convertHeicToJpeg(source, "20261229_110626.heic");

    expect(heic2anyMock).toHaveBeenCalledTimes(1);
    expect(heic2anyMock).toHaveBeenCalledWith({
      blob: source,
      toType: "image/jpeg",
      quality: HEIC_JPEG_QUALITY,
    });
    expect(result).not.toBeNull();
    expect(result?.name).toBe("20261229_110626.jpg");
    expect(result?.mime).toBe("image/jpeg");
    expect(result?.blob.type).toBe("image/jpeg");
    expect(result?.blob.size).toBe(jpegBytes.length);
  });

  it("변환 결과가 여러 장 배열이면 첫 장(대표 사진)을 쓴다", async () => {
    heic2anyMock.mockResolvedValueOnce([
      new Blob([new Uint8Array([1])], { type: "image/jpeg" }),
      new Blob([new Uint8Array([2, 2])], { type: "image/jpeg" }),
    ]);
    const result = await convertHeicToJpeg(new Blob(["x"]), "burst.heic");
    expect(result?.blob.size).toBe(1);
    expect(result?.name).toBe("burst.jpg");
  });

  it("변환이 실패하면 예외 대신 null 을 돌려줘 원본 그대로 올리는 폴백으로 간다", async () => {
    heic2anyMock.mockRejectedValueOnce(new Error("parse failed"));
    await expect(convertHeicToJpeg(new Blob(["x"]), "bad.heic")).resolves.toBeNull();
  });

  it("변환 결과가 비어 있으면 null", async () => {
    heic2anyMock.mockResolvedValueOnce(new Blob([]));
    await expect(convertHeicToJpeg(new Blob(["x"]), "empty.heic")).resolves.toBeNull();
  });

  it("빈 파일은 라이브러리를 부르지 않고 바로 null", async () => {
    await expect(convertHeicToJpeg(new Blob([]), "zero.heic")).resolves.toBeNull();
    expect(heic2anyMock).not.toHaveBeenCalled();
  });
});
