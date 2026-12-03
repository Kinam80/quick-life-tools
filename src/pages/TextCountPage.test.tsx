import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import App from "../App";

function openTextCount() {
  window.location.hash = "#/text-count";
  return render(<App />);
}

describe("글자 수·바이트 세기", () => {
  it("붙여넣는 즉시 글자·바이트·줄·문단을 센다", () => {
    openTextCount();
    const textarea = screen.getByLabelText("글 붙여넣기");
    fireEvent.change(textarea, { target: { value: "안녕하세요\n\n반가워요" } });

    expect(screen.getByTestId("chars-without-spaces")).toHaveTextContent("9자");
    expect(screen.getByText("공백 포함 11자 · 단어 2개")).toBeInTheDocument();
    expect(screen.getByText("29 byte")).toBeInTheDocument();
    expect(screen.getByText("20 byte")).toBeInTheDocument();
    expect(screen.getByText("3줄")).toBeInTheDocument();
    const paragraphCell = screen.getByText("문단 수").closest(".stat-cell");
    expect(within(paragraphCell as HTMLElement).getByText("2개")).toBeInTheDocument();
  });

  it("전체 지우기를 누르면 0으로 돌아간다", async () => {
    const user = userEvent.setup();
    openTextCount();
    const textarea = screen.getByLabelText("글 붙여넣기");
    await user.type(textarea, "테스트");
    expect(screen.getByTestId("chars-without-spaces")).toHaveTextContent("3자");

    await user.click(screen.getByRole("button", { name: "전체 지우기" }));
    expect(textarea).toHaveValue("");
    expect(screen.getByTestId("chars-without-spaces")).toHaveTextContent("0자");
  });

  it("결과 요약을 복사한다", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    openTextCount();
    fireEvent.change(screen.getByLabelText("글 붙여넣기"), { target: { value: "가나다" } });

    fireEvent.click(screen.getByRole("button", { name: /글자 수 결과 복사/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("공백 포함 3자 / 공백 제외 3자"),
    );
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("UTF-8 9 byte / EUC-KR 6 byte"));
  });
});
