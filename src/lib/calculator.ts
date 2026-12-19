/**
 * 사칙연산 계산기 엔진 (순수 함수).
 *
 * 화면(CalculatorPage)과 테스트가 함께 씁니다. 일반 계산 동작은 표준 계산기와 같고,
 * 표시값이 `3000` 인 상태에서 `+` 를 연속 3번 누르면 `activated` 이 켜집니다.
 * (`3000+100=` 처럼 숫자를 이어 입력하면 연속 횟수가 초기화되어 평소처럼 계산됩니다.)
 */

export type CalcOperator = "+" | "-" | "×" | "÷";

export interface CalcState {
  /** 지금 화면에 보이는 숫자 문자열 */
  display: string;
  /** 직전 연산의 누적값 */
  accumulator: number | null;
  /** 대기 중인 연산자 */
  pendingOp: CalcOperator | null;
  /** 다음 숫자 입력이 새 숫자를 시작하는지 */
  waitingForOperand: boolean;
  /** `3000` 에서 연속으로 누른 `+` 횟수 */
  streak: number;
  /** 계산 오류 메시지 (예: 0으로 나누기) */
  error: string | null;
  /** 이번 입력으로 숨겨진 입구가 열렸는지 */
  activated: boolean;
}

export const TRIGGER_DISPLAY = "3000";
export const TRIGGER_PRESS_COUNT = 3;
export const MAX_DISPLAY_DIGITS = 15;

const ERROR_DIV_ZERO = "0으로 나눌 수 없어요.";

export function createInitialCalcState(): CalcState {
  return {
    display: "0",
    accumulator: null,
    pendingOp: null,
    waitingForOperand: false,
    streak: 0,
    error: null,
    activated: false,
  };
}

/** 계산 결과를 화면용 문자열로 정리합니다. (부동소수점 꼬리 제거) */
export function formatCalcNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  if (Object.is(value, -0)) return "0";
  const rounded = Number.parseFloat(value.toPrecision(12));
  if (Math.abs(rounded) >= 1e15) return rounded.toExponential(6).replace(/\.?0+e/, "e");
  return String(rounded);
}

/** 사칙연산 — 0으로 나누면 null */
export function applyOperator(a: number, op: CalcOperator, b: number): number | null {
  switch (op) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "×":
      return a * b;
    case "÷":
      if (b === 0) return null;
      return a / b;
    default:
      return b;
  }
}

export function operatorSymbol(op: CalcOperator): string {
  return op === "-" ? "−" : op;
}

function errorState(message: string): CalcState {
  return { ...createInitialCalcState(), display: "0", error: message, waitingForOperand: true };
}

function digitCount(display: string): number {
  return display.replace(/[^0-9]/g, "").length;
}

/** 숫자 키(0~9) */
export function inputDigit(state: CalcState, digit: string): CalcState {
  const d = digit.replace(/[^0-9]/g, "");
  if (!d) return state;
  if (state.error) {
    return { ...createInitialCalcState(), display: d === "0" ? "0" : d, streak: 0 };
  }
  if (state.waitingForOperand) {
    return {
      ...state,
      display: d === "0" ? "0" : d,
      waitingForOperand: false,
      streak: 0,
      activated: false,
    };
  }
  const current = state.display;
  if (current === "0") {
    return { ...state, display: d === "0" ? "0" : d, streak: 0, activated: false };
  }
  if (current === "-0") {
    return { ...state, display: d === "0" ? "-0" : `-${d}`, streak: 0, activated: false };
  }
  if (digitCount(current) >= MAX_DISPLAY_DIGITS) {
    return { ...state, streak: 0, activated: false };
  }
  return { ...state, display: current + d, streak: 0, activated: false };
}

/** 소수점 키 */
export function inputDecimal(state: CalcState): CalcState {
  if (state.error) {
    return { ...createInitialCalcState(), display: "0.", waitingForOperand: false };
  }
  if (state.waitingForOperand) {
    return { ...state, display: "0.", waitingForOperand: false, streak: 0, activated: false };
  }
  if (state.display.includes(".")) {
    return { ...state, streak: 0, activated: false };
  }
  return { ...state, display: `${state.display}.`, streak: 0, activated: false };
}

/** 연산자 키(+ − × ÷) */
export function inputOperator(state: CalcState, op: CalcOperator): CalcState {
  const base = state.error ? createInitialCalcState() : state;
  const value = Number.parseFloat(base.display);
  let display = base.display;
  let accumulator = base.accumulator;

  if (base.pendingOp !== null && !base.waitingForOperand) {
    const result = applyOperator(base.accumulator ?? 0, base.pendingOp, value);
    if (result === null) return errorState(ERROR_DIV_ZERO);
    display = formatCalcNumber(result);
    accumulator = result;
  } else if (accumulator === null) {
    accumulator = Number.isFinite(value) ? value : 0;
  }

  // 숨겨진 입구: 표시값이 3000 일 때 '+' 를 연속 3번
  let streak = 0;
  let activated = false;
  if (op === "+" && display === TRIGGER_DISPLAY) {
    const continuing = base.pendingOp === "+" && base.waitingForOperand && base.streak > 0;
    streak = continuing ? base.streak + 1 : 1;
    if (streak >= TRIGGER_PRESS_COUNT) {
      activated = true;
      streak = 0;
    }
  }

  return {
    display,
    accumulator,
    pendingOp: op,
    waitingForOperand: true,
    streak,
    error: null,
    activated,
  };
}

/** = 키 */
export function evaluate(state: CalcState): CalcState {
  if (state.error) return createInitialCalcState();
  if (state.pendingOp === null) {
    return { ...state, waitingForOperand: true, streak: 0, activated: false };
  }
  const value = Number.parseFloat(state.display);
  const result = applyOperator(state.accumulator ?? 0, state.pendingOp, value);
  if (result === null) return errorState(ERROR_DIV_ZERO);
  return {
    display: formatCalcNumber(result),
    accumulator: null,
    pendingOp: null,
    waitingForOperand: true,
    streak: 0,
    error: null,
    activated: false,
  };
}

/** C(전체 지우기) */
export function clearAll(_state: CalcState): CalcState {
  return createInitialCalcState();
}

/** 한 글자 지우기 */
export function backspace(state: CalcState): CalcState {
  if (state.error) return createInitialCalcState();
  if (state.waitingForOperand) {
    return { ...state, streak: 0, activated: false };
  }
  const trimmed = state.display.slice(0, -1);
  const next = trimmed === "" || trimmed === "-" ? "0" : trimmed;
  return { ...state, display: next, streak: 0, activated: false };
}

/** ± 부호 바꾸기 */
export function toggleSign(state: CalcState): CalcState {
  if (state.error) return state;
  if (state.display === "0") return { ...state, streak: 0, activated: false };
  const next = state.display.startsWith("-") ? state.display.slice(1) : `-${state.display}`;
  return { ...state, display: next, waitingForOperand: false, streak: 0, activated: false };
}

/** % (표시값을 100으로 나누기) */
export function percent(state: CalcState): CalcState {
  if (state.error) return state;
  const value = Number.parseFloat(state.display);
  if (!Number.isFinite(value)) return state;
  return {
    ...state,
    display: formatCalcNumber(value / 100),
    waitingForOperand: false,
    streak: 0,
    activated: false,
  };
}

/** 키값 하나를 적용합니다. 화면의 버튼·키보드가 같은 표를 쓰도록 문자열 키로 받습니다. */
export function pressCalcKey(state: CalcState, key: string): CalcState {
  if (/^[0-9]$/.test(key)) return inputDigit(state, key);
  switch (key) {
    case ".":
      return inputDecimal(state);
    case "+":
    case "-":
    case "×":
    case "÷":
      return inputOperator(state, key);
    case "=":
    case "Enter":
      return evaluate(state);
    case "C":
    case "Escape":
      return clearAll(state);
    case "⌫":
    case "Backspace":
      return backspace(state);
    case "±":
      return toggleSign(state);
    case "%":
      return percent(state);
    default:
      return state;
  }
}

/** 상단 보조 표시용 식 (예: "3000 +") */
export function expressionText(state: CalcState): string {
  if (state.pendingOp === null || state.accumulator === null) return "";
  return `${formatCalcNumber(state.accumulator)} ${operatorSymbol(state.pendingOp)}`;
}

