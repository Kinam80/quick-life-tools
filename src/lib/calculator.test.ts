import { describe, expect, it } from "vitest";
import {
  backspace,
  clearAll,
  createInitialCalcState,
  evaluate,
  expressionText,
  inputDecimal,
  inputDigit,
  inputOperator,
  percent,
  pressCalcKey,
  toggleSign,
  type CalcState,
} from "./calculator";

function type(keys: string, from: CalcState = createInitialCalcState()): CalcState {
  return keys.split("").reduce((state, key) => {
    // 소수점·연산자·= 만 따로, 나머지는 숫자
    if (key === ".") return inputDecimal(state);
    return pressCalcKey(state, key);
  }, from);
}

describe("계산기 엔진 — 일반 사칙연산", () => {
  it("처음에는 0 을 보여 준다", () => {
    const state = createInitialCalcState();
    expect(state.display).toBe("0");
    expect(expressionText(state)).toBe("");
  });

  it("3000 + 100 = 3100", () => {
    const state = type("3000+100=");
    expect(state.display).toBe("3100");
    expect(state.activated).toBe(false);
  });

  it("사칙연산을 차례로 계산하고 연산자 우선순위 없이 누른 순서대로 계산한다", () => {
    expect(type("2+3×4=").display).toBe("20"); // (2+3)×4
    expect(type("10-3×2=").display).toBe("14");
    expect(type("7÷2=").display).toBe("3.5");
  });

  it("소수점은 한 번만 들어가고 0. 으로 시작한다", () => {
    expect(type("..").display).toBe("0."); // 첫 . → 0., 두 번째 . 무시
    expect(type("1.5+2.25=").display).toBe("3.75");
    expect(type("5." + ".").display).toBe("5.");
  });

  it("연산자를 연달아 눌러도 마지막 연산자만 쓰인다", () => {
    expect(type("3000++100=").display).toBe("3100");
    expect(type("5+×3=").display).toBe("15");
  });

  it("= 다음에 숫자를 이어 누르면 새 계산을 시작한다", () => {
    const first = type("2+3=");
    expect(first.display).toBe("5");
    expect(type("7=", first).display).toBe("7");
  });

  it("0으로 나누면 오류를 보여 주고 C 로 되돌린다", () => {
    const state = type("5÷0=");
    expect(state.error).toBe("0으로 나눌 수 없어요.");
    expect(state.display).toBe("0");
    expect(clearAll(state)).toEqual(createInitialCalcState());
    expect(type("4×5=", clearAll(state)).display).toBe("20");
  });

  it("⌫ 는 한 글자만 지우고, ± 와 % 가 동작한다", () => {
    expect(backspace(type("123")).display).toBe("12");
    expect(backspace(type("5")).display).toBe("0");
    expect(toggleSign(type("50")).display).toBe("-50");
    expect(toggleSign(toggleSign(type("50"))).display).toBe("50");
    expect(percent(type("50")).display).toBe("0.5");
  });

  it("C 는 모든 상태를 처음으로 되돌린다", () => {
    const state = clearAll(type("3000+100"));
    expect(state).toEqual(createInitialCalcState());
  });

  it("긴 숫자는 15자리까지만 입력한다", () => {
    const state = type("12345678901234567890");
    expect(state.display).toBe("123456789012345");
  });
});

describe("숨겨진 입구 — 3000 에서 + 세 번", () => {
  it("3000 → + → + → + 에서 세 번째에 열린다", () => {
    const one = type("3000+");
    expect(one.activated).toBe(false);
    expect(one.streak).toBe(1);
    const two = inputOperator(one, "+");
    expect(two.activated).toBe(false);
    expect(two.streak).toBe(2);
    const three = inputOperator(two, "+");
    expect(three.activated).toBe(true);
    expect(three.display).toBe("3000");
  });

  it("3000+100= 처럼 숫자를 이어 입력하면 평소 계산 그대로이고 열리지 않는다", () => {
    const state = type("3000+100=");
    expect(state.activated).toBe(false);
    expect(state.streak).toBe(0);
    expect(state.display).toBe("3100");
  });

  it("3000++ 뒤 숫자를 넣으면 연속 횟수가 초기화된다", () => {
    const typed = type("3000++100=");
    expect(typed.activated).toBe(false);
    expect(typed.display).toBe("3100");
  });

  it("3000 이 아닌 숫자에서는 + 를 여러 번 눌러도 열리지 않는다", () => {
    const state = type("300+");
    const twice = inputOperator(state, "+");
    const thrice = inputOperator(twice, "+");
    expect(thrice.activated).toBe(false);
  });

  it("다른 연산자를 누르면 연속 횟수가 0 이 된다", () => {
    const once = type("3000+");
    const minus = inputOperator(once, "-");
    expect(minus.streak).toBe(0);
    const plusAgain = inputOperator(minus, "+");
    expect(plusAgain.streak).toBe(1);
    expect(plusAgain.activated).toBe(false);
  });

  it("= 로 결과 3000 을 만든 뒤에도 + 세 번으로 열린다", () => {
    const result = type("1000×3=");
    expect(result.display).toBe("3000");
    const one = inputOperator(result, "+");
    expect(one.activated).toBe(false);
    const two = inputOperator(one, "+");
    const three = inputOperator(two, "+");
    expect(three.activated).toBe(true);
  });

  it("3000 에 소수점을 붙이면(3000.) 열리지 않는다", () => {
    const state = type("3000.");
    const opened = type("+++", state);
    expect(opened.activated).toBe(false);
  });
});

// inputDigit 직접 호출도 함께 확인
describe("숫자 입력", () => {
  it("앞자리 0 은 숫자로 바뀐다", () => {
    let state = createInitialCalcState();
    state = inputDigit(state, "0");
    expect(state.display).toBe("0");
    state = inputDigit(state, "5");
    expect(state.display).toBe("5");
  });

  it("evaluate 는 대기 중인 연산자가 없으면 표시를 유지한다", () => {
    const state = inputDigit(createInitialCalcState(), "9");
    expect(evaluate(state).display).toBe("9");
  });

  it("음수 표시(−50)를 + 로 이으면 계산된다", () => {
    const negative = toggleSign(type("50"));
    const plus = inputOperator(negative, "+");
    const result = evaluate(pressCalcKey(pressCalcKey(plus, "1"), "0"));
    expect(result.display).toBe("-40");
  });
});
