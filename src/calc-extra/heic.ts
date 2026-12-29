/**
 * HEIC/HEIF(갤럭시·아이폰 고효율 사진) → JPEG 브라우저 변환 도우미.
 *
 * 안드로이드 크롬은 `.heic` 사진을 `<img>` 로 바로 그리지 못해 깨진 아이콘으로 보입니다.
 * 그래서 무료 브라우저 라이브러리 heic2any(libheif WASM)를 **동적 import** 로만 불러와
 * — 메인 계산기 번들은 그대로 가볍게 — 다음 두 곳에서 JPEG 로 바꿉니다.
 *
 *   1) 보내기 전: .heic/.heif 사진을 JPEG(품질 0.9)로 변환해 기존 E2EE 업로드로 보냅니다.
 *      변환에 실패하면 원본 그대로 올리고 안내를 띄웁니다(받는 사람은 다운로드로 확인).
 *   2) 이미 올라간 .heic 첨부: 복호화한 Blob 을 JPEG 로 바꿔 인라인 미리보기를 띄웁니다.
 *      변환에 실패하면 미리보기 대신 다운로드 버튼을 쓰도록 안내합니다.
 *
 * 변환 함수는 절대 예외를 던지지 않고 실패 시 `null` 을 돌려줍니다(폴백 경로).
 */

/** 서버·브라우저가 주는 HEIC/HEIF 계열 MIME */
export const HEIC_MIME_TYPES = [
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
];

const HEIC_EXT_RE = /\.(heic|heif)$/i;
export const HEIC_JPEG_QUALITY = 0.9;

export interface ConvertedImage {
  blob: Blob;
  name: string;
  mime: string;
}

/**
 * 이 파일이 HEIC/HEIF 사진인가?
 * 확장자(.heic/.heif) 또는 MIME(image/heic·image/heif 계열) 중 하나라도 맞으면 참.
 * 안드로이드 선택창은 MIME 을 비워 보내는 경우가 있어 둘 다 봅니다.
 */
export function isHeic(mime: string, name: string): boolean {
  const cleanMime = (mime || "").trim().toLowerCase();
  if (HEIC_MIME_TYPES.includes(cleanMime)) return true;
  return HEIC_EXT_RE.test((name || "").trim());
}

/** `20261229_110626.heic` → `20261229_110626.jpg` (확장자가 heic/heif 가 아니면 그대로 + .jpg) */
export function jpegNameFor(name: string): string {
  const trimmed = (name || "").trim() || "photo";
  const replaced = trimmed.replace(/\.(heic|heif)$/i, ".jpg");
  return replaced === trimmed ? `${trimmed}.jpg` : replaced;
}

type Heic2AnyFn = (options: {
  blob: Blob;
  toType?: string;
  quality?: number;
}) => Promise<Blob | Blob[]>;

/**
 * HEIC/HEIF Blob 을 JPEG Blob 으로 바꿉니다.
 * 무거운 변환 라이브러리는 여기서만 동적 import 하므로 `3000+++` 로 화면을 열기 전에는
 * 내려받지 않습니다. 실패(지원하지 않는 기기·손상된 파일·라이브러리 로드 실패)하면 null.
 */
export async function convertHeicToJpeg(
  input: Blob,
  name: string,
  quality: number = HEIC_JPEG_QUALITY,
): Promise<ConvertedImage | null> {
  if (!input || input.size <= 0) return null;
  try {
    const mod = await import("heic2any");
    const candidate = (mod as { default?: unknown }).default ?? mod;
    if (typeof candidate !== "function") return null;
    const converted = await (candidate as Heic2AnyFn)({
      blob: input,
      toType: "image/jpeg",
      quality,
    });
    const output = Array.isArray(converted) ? converted[0] : converted;
    if (!output || output.size <= 0) return null;
    return {
      blob: new Blob([output], { type: "image/jpeg" }),
      name: jpegNameFor(name),
      mime: "image/jpeg",
    };
  } catch {
    return null;
  }
}
