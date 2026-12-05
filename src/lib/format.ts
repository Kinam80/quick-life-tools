/** 숫자 표시/입력 공통 유틸. 계산 로직과 분리해 테스트합니다. */

/** "1,234,567" 같은 입력에서 숫자만 뽑습니다. (음수 허용) */
export function parseNumberInput(input: string): number | null {
  const cleaned = input.replace(/[\s,₩원]/g, "");
  if (cleaned === "" || cleaned === "-" || cleaned === "." || cleaned === "-.") return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/**
 * 입력값 검증 메시지.
 * - 빈 값은 오류가 아니라 "아직 입력 전" 상태이므로 null.
 * - `positive: true` 면 0과 음수를 오류로 봅니다. (직접 입력한 환율)
 */
export function numberInputMessage(
  input: string,
  options: { positive?: boolean } = {},
): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/[\s,₩원]/g, "");
  if (cleaned === "") return "숫자만 입력해 주세요. 예: 1,000";
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return "숫자만 입력해 주세요. 예: 1,000";
  if (options.positive && value <= 0) return "0보다 큰 값을 입력해 주세요.";
  return null;
}

/** 1234567 -> "1,234,567" */
export function formatNumber(value: number, maxDecimals = 0): string {
  if (!Number.isFinite(value)) return "-";
  return value.toLocaleString("ko-KR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}

/** 원 단위는 반올림해 정수로 보여 줍니다. */
export function formatKRW(value: number): string {
  if (!Number.isFinite(value)) return "-";
  return `${formatNumber(Math.round(value))}원`;
}

/** 너무 길어지지 않도록 유효 숫자 기준으로 정리합니다. (0.000001 같은 값 대응) */
export function formatSmart(value: number, maxDecimals = 6): string {
  if (!Number.isFinite(value)) return "-";
  if (value === 0) return "0";
  const abs = Math.abs(value);
  if (abs >= 1) {
    return value.toLocaleString("ko-KR", { maximumFractionDigits: Math.min(maxDecimals, 3) });
  }
  return value.toLocaleString("ko-KR", { maximumFractionDigits: maxDecimals });
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 화면 낭독기용: 숫자를 읽기 좋은 문자열로 */
export function formatSpokenKRW(value: number): string {
  return `${formatNumber(Math.round(value))}원`;
}
