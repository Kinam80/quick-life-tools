import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";

const MENU = ["김치찌개", "된장찌개", "제육볶음", "짜장면", "마라탕", "샐러드"];

function openRandom() {
  window.location.hash = "#/random";
  return render(<App />);
}

function drawAndFinish() {
  fireEvent.click(screen.getByTestId("draw-button"));
  act(() => {
    vi.advanceTimersByTime(1200);
  });
}

describe("랜덤 뽑기", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("기본 점심 메뉴 6종에서 1명을 뽑는다", () => {
    vi.useFakeTimers();
    openRandom();
    expect(screen.getByLabelText("뽑을 항목")).toHaveValue(MENU.join("\n"));

    drawAndFinish();
    const winners = screen.getByTestId("winners");
    const text = winners.textContent ?? "";
    expect(MENU.some((menu) => text.includes(menu))).toBe(true);
    expect(screen.queryByTestId("rolling")).not.toBeInTheDocument();
  });

  it("인원을 늘리면 여러 명을 중복 없이 뽑는다", () => {
    vi.useFakeTimers();
    openRandom();
    fireEvent.click(screen.getByRole("button", { name: "뽑을 인원 늘리기" }));
    fireEvent.click(screen.getByRole("button", { name: "뽑을 인원 늘리기" }));
    expect(screen.getByTestId("winner-count")).toHaveTextContent("3명");

    drawAndFinish();
    const chips = Array.from(screen.getByTestId("winners").querySelectorAll(".winner-chip"));
    expect(chips).toHaveLength(3);
    const names = chips.map((chip) => chip.textContent?.replace("🎉", "").trim());
    expect(new Set(names).size).toBe(3);
  });

  it("이전 당첨자를 제외하고 다시 뽑는다", () => {
    vi.useFakeTimers();
    openRandom();
    drawAndFinish();
    const first = screen.getByTestId("winners").querySelector(".winner-chip")?.textContent ?? "";

    fireEvent.click(screen.getByRole("checkbox", { name: "이전 당첨자 제외" }));
    drawAndFinish();
    const second = screen.getByTestId("winners").querySelector(".winner-chip")?.textContent ?? "";
    expect(second).not.toBe(first);
    expect(screen.getByText(/남은 후보 5개/)).toBeInTheDocument();
  });

  it("참가자 순서를 1번부터 섞어 준다", () => {
    openRandom();
    fireEvent.click(screen.getByRole("button", { name: /순서 정하기/ }));
    expect(screen.getByLabelText("참가자")).toHaveValue("기남\n지수\n민준\n서연\n도윤");

    fireEvent.click(screen.getByTestId("draw-button"));
    const list = screen.getByTestId("order-list");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(items.map((item) => item.querySelector(".order-number")?.textContent)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
    ]);
    expect(new Set(items.map((item) => item.querySelector(".order-name")?.textContent)).size).toBe(5);
  });

  it("항목이 없으면 뽑기 버튼이 비활성화된다", () => {
    openRandom();
    fireEvent.change(screen.getByLabelText("뽑을 항목"), { target: { value: "" } });
    expect(screen.getByTestId("draw-button")).toBeDisabled();
  });

  it("뽑은 결과를 복사한다", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    openRandom();
    drawAndFinish();
    vi.useRealTimers();

    fireEvent.click(screen.getByRole("button", { name: /뽑기 결과 복사/ }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining("🎲 뽑기 결과: ")),
    );
  });
});
