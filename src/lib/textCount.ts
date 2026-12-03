/** 글자 수·바이트 세기 */

export interface TextStats {
  /** 공백 포함 글자 수 (이모지 1개 = 1자) */
  charsWithSpaces: number;
  /** 공백·줄바꿈·탭 제외 글자 수 */
  charsWithoutSpaces: number;
  /** 공백 기준 단어 수 */
  words: number;
  /** 줄 수 (빈 문자열은 0) */
  lines: number;
  /** 빈 줄로 구분한 문단 수 */
  paragraphs: number;
  /** UTF-8 바이트 */
  utf8Bytes: number;
  /** EUC-KR 근사 바이트 (ASCII 1, 그 외 2) */
  eucKrBytes: number;
}

const SPACE_PATTERN = /[\s\u00a0]/;

export function countText(input: string): TextStats {
  const text = input ?? "";
  const chars = Array.from(text);
  const visible = chars.filter((char) => !SPACE_PATTERN.test(char));

  let eucKrBytes = 0;
  for (const char of chars) {
    const code = char.codePointAt(0) ?? 0;
    eucKrBytes += code <= 0x7f ? 1 : 2;
  }

  const lines = text.length === 0 ? 0 : text.split(/\r\n|\r|\n/).length;
  const paragraphs =
    text.trim().length === 0
      ? 0
      : text
          .split(/\n\s*\n/)
          .map((block) => block.trim())
          .filter(Boolean).length;

  const words = text.trim().length === 0 ? 0 : text.trim().split(/\s+/).length;

  return {
    charsWithSpaces: chars.length,
    charsWithoutSpaces: visible.length,
    words,
    lines,
    paragraphs,
    utf8Bytes: new TextEncoder().encode(text).length,
    eucKrBytes,
  };
}

/** 카운터 목록을 화면에 그대로 쓰기 좋은 형태로 */
export function statRows(stats: TextStats): { label: string; value: string; hint?: string }[] {
  return [
    { label: "공백 포함", value: `${stats.charsWithSpaces.toLocaleString("ko-KR")}자` },
    { label: "공백 제외", value: `${stats.charsWithoutSpaces.toLocaleString("ko-KR")}자` },
    { label: "단어 수", value: `${stats.words.toLocaleString("ko-KR")}개` },
    {
      label: "UTF-8",
      value: `${stats.utf8Bytes.toLocaleString("ko-KR")} byte`,
      hint: "한글 3바이트",
    },
    {
      label: "EUC-KR",
      value: `${stats.eucKrBytes.toLocaleString("ko-KR")} byte`,
      hint: "한글 2바이트",
    },
    { label: "줄 수", value: `${stats.lines.toLocaleString("ko-KR")}줄` },
    { label: "문단 수", value: `${stats.paragraphs.toLocaleString("ko-KR")}개` },
  ];
}

/** 복사용 요약 텍스트 */
export function buildStatsText(stats: TextStats): string {
  return [
    `공백 포함 ${stats.charsWithSpaces}자 / 공백 제외 ${stats.charsWithoutSpaces}자`,
    `UTF-8 ${stats.utf8Bytes} byte / EUC-KR ${stats.eucKrBytes} byte`,
    `줄 ${stats.lines} / 문단 ${stats.paragraphs}`,
  ].join("\n");
}
