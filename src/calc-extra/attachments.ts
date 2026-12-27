/**
 * 시크릿 가든 첨부(사진·음악·파일) — 파일 종류 판별 · 용량 표시 도우미.
 *
 * 안드로이드 파일 선택창은 사진·음악 파일의 종류(MIME)를 비워 보내는 경우가 있어
 * 파일 이름의 확장자로도 사진/음악을 알아봅니다. 서버에는 이 값이 암호문 안에만
 * 들어가므로 여기서 정한 MIME 은 브라우저에서 미리보기·재생에만 쓰입니다.
 */

export type AttachmentKind = "image" | "audio" | "file";

const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  heic: "image/heic",
  heif: "image/heif",
  avif: "image/avif",
  svg: "image/svg+xml",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  mp4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  flac: "audio/flac",
  aac: "audio/aac",
  weba: "audio/webm",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  zip: "application/zip",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  hwp: "application/x-hwp",
  hwpx: "application/x-hwpx",
};

function extensionOf(name: string): string {
  const match = /\.([A-Za-z0-9]{1,8})$/.exec(name.trim());
  return match ? match[1].toLowerCase() : "";
}

/** 브라우저가 준 type 이 비어 있으면 확장자로 추정한 MIME 을 돌려줍니다. */
export function guessMime(type: string, name: string): string {
  const clean = (type || "").trim().toLowerCase();
  if (clean) return clean;
  return EXT_MIME[extensionOf(name)] || "application/octet-stream";
}

/** 사진(image/*) · 음악(audio/*) · 일반 파일 구분 */
export function attachmentKind(mime: string, name: string): AttachmentKind {
  const resolved = guessMime(mime, name);
  if (resolved.startsWith("image/")) return "image";
  if (resolved.startsWith("audio/")) return "audio";
  return "file";
}

/** 1234 → "1.2KB", 3_200_000 → "3.1MB" */
export function formatFileSize(bytes: number): string {
  const value = Number.isFinite(bytes) ? Math.max(0, Math.floor(bytes)) : 0;
  if (value < 1024) return `${value}B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)}KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)}MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)}GB`;
}
