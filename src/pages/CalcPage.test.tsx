import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import App from "../App";

function openCalc() {
  window.location.hash = "#/calc";
  return render(<App />);
}

describe("모임 정산·더치페이", () => {
  it("기본값(87,000원 / 4명 / 100원 올림)을 계산한다", () => {
    openCalc();
    expect(screen.getByTestId("people-value")).toHaveTextContent("4명");
    expect(screen.getByTestId("per-person")).toHaveTextContent("21,800");
    expect(screen.getByText(/200원 더 걷힘/)).toBeInTheDocument();
  });

  it("인원을 늘리고 줄일 수 있다", async () => {
    const user = userEvent.setup();
    openCalc();
    await user.click(screen.getByRole("button", { name: "인원 늘리기" }));
    expect(screen.getByTestId("people-value")).toHaveTextContent("5명");
    expect(screen.getByTestId("per-person")).toHaveTextContent("17,400");

    await user.click(screen.getByRole("button", { name: "인원 줄이기" }));
    expect(screen.getByTestId("people-value")).toHaveTextContent("4명");
  });

  it("올림/버림과 반올림 단위를 바꾼다", async () => {
    const user = userEvent.setup();
    openCalc();
    await user.click(screen.getByRole("button", { name: /버림/ }));
    expect(screen.getByTestId("per-person")).toHaveTextContent("21,700");
    expect(screen.getByText(/200원 남음/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "1,000원" }));
    expect(screen.getByTestId("per-person")).toHaveTextContent("21,000");
  });

  it("카카오톡 정산 문구를 복사한다", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    openCalc();

    fireEvent.click(screen.getByRole("button", { name: /카카오톡 정산 문구 복사/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const copied = writeText.mock.calls[0][0] as string;
    expect(copied).toContain("총 87,000원 · 4명");
    expect(copied).toContain("1인당 21,800원 (100원 올림)");
    expect(copied).toContain("200원 더 걷힘");
    expect(copied).toContain("각자 21,800원 보내 주세요!");
  });

  it("금액이 없으면 계산하지 않는다", async () => {
    const user = userEvent.setup();
    openCalc();
    const input = screen.getByLabelText("총 금액");
    await user.clear(input);
    expect(screen.getByText(/총 금액을 입력하면/)).toBeInTheDocument();
  });
});

describe("퍼센트 계산", () => {
  it("세 가지 퍼센트 계산을 동시에 보여 준다", async () => {
    const user = userEvent.setup();
    openCalc();
    await user.click(screen.getByRole("button", { name: /퍼센트 계산/ }));

    expect(screen.getByTestId("percent-of")).toHaveTextContent("45,000원");
    expect(screen.getByTestId("discount-final")).toHaveTextContent("40,000원");
    expect(screen.getByText("할인액 10,000원")).toBeInTheDocument();
    expect(screen.getByTestId("percent-change")).toHaveTextContent("+20%");
    expect(screen.getByText("증가했어요")).toBeInTheDocument();
  });

  it("값을 바꾸면 즉시 다시 계산한다", async () => {
    const user = userEvent.setup();
    openCalc();
    await user.click(screen.getByRole("button", { name: /퍼센트 계산/ }));

    const percentInput = screen.getByLabelText("퍼센트 B");
    await user.clear(percentInput);
    await user.type(percentInput, "10");
    expect(screen.getByTestId("percent-of")).toHaveTextContent("30,000원");
  });

  it("0에서의 증감률은 계산하지 않는다", async () => {
    const user = userEvent.setup();
    openCalc();
    await user.click(screen.getByRole("button", { name: /퍼센트 계산/ }));
    const fromInput = screen.getByLabelText("변화 전 A");
    await user.clear(fromInput);
    await user.type(fromInput, "0");
    expect(screen.getByTestId("percent-change")).toHaveTextContent("—");
    expect(screen.getByText("0에서의 변화는 계산할 수 없어요.")).toBeInTheDocument();
  });
});
