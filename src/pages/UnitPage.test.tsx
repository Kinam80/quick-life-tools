import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import App from "../App";

function openUnit() {
  window.location.hash = "#/unit";
  return render(<App />);
}

describe("생활 단위 변환기", () => {
  it("10평을 ㎡로 바로 보여 준다", () => {
    openUnit();
    expect(screen.getByTestId("unit-converted")).toHaveTextContent("33.06㎡");
    expect(screen.getByLabelText("변환 전")).toHaveValue("10");
    expect(document.title).toContain("생활 단위 변환기");
  });

  it("84㎡ 프리셋을 누르면 평으로 바꾼다", async () => {
    const user = userEvent.setup();
    openUnit();
    await user.click(screen.getByRole("button", { name: "84㎡" }));
    expect(screen.getByTestId("unit-converted")).toHaveTextContent("25.41평");
    expect(screen.getByLabelText("변환 전")).toHaveValue("84");
  });

  it("반대쪽 입력도 실시간으로 반영된다 (양방향)", async () => {
    const user = userEvent.setup();
    openUnit();
    await user.click(screen.getByRole("button", { name: /온도/ }));
    expect(screen.getByTestId("unit-converted")).toHaveTextContent("0°C");

    const toInput = screen.getByLabelText("변환 후");
    await user.clear(toInput);
    await user.type(toInput, "100");
    expect(screen.getByLabelText("변환 전")).toHaveValue("212");
    expect(screen.getByTestId("unit-converted")).toHaveTextContent("100°C");
  });

  it("단위를 맞바꾼다", async () => {
    const user = userEvent.setup();
    openUnit();
    await user.click(screen.getByRole("button", { name: "단위 맞바꾸기" }));
    expect(screen.getByLabelText("변환 전")).toHaveValue("33.06");
    expect(screen.getByTestId("unit-converted")).toHaveTextContent("10평");
  });

  it("길이·무게 탭도 변환한다", async () => {
    const user = userEvent.setup();
    openUnit();
    await user.click(screen.getByRole("button", { name: /길이/ }));
    expect(screen.getByTestId("unit-converted")).toHaveTextContent("68.58cm");

    await user.click(screen.getByRole("button", { name: "55인치" }));
    expect(screen.getByTestId("unit-converted")).toHaveTextContent("139.7cm");

    await user.click(screen.getByRole("button", { name: /무게/ }));
    expect(screen.getByTestId("unit-converted")).toHaveTextContent("0.45kg");
  });

  it("변환 결과를 복사한다", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    openUnit();
    fireEvent.click(screen.getByRole("button", { name: /단위 변환 결과 복사/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("10 평 = 33.06 ㎡"));
  });
});
