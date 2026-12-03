import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import App from "../App";
import { NAMING_FAVORITES_KEY } from "../lib/storage";

function openNaming() {
  window.location.hash = "#/naming";
  return render(<App />);
}

function names(): string[] {
  const list = screen.getByTestId("name-list");
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.querySelector(".name-text")?.textContent ?? "");
}

describe("이름·닉네임·팀명 조합기", () => {
  it("기본 설정으로 3글자 후보 10개를 만든다", () => {
    openNaming();
    const result = names();
    expect(result).toHaveLength(10);
    expect(new Set(result).size).toBe(10);
    result.forEach((name) => expect(Array.from(name)).toHaveLength(3));
    expect(screen.getByText("추천 이름 10개")).toBeInTheDocument();
  });

  it("용도·분위기·글자 수를 바꾸면 다시 만든다", async () => {
    const user = userEvent.setup();
    openNaming();
    await user.click(screen.getByRole("button", { name: /모임\/팀명/ }));
    await user.click(screen.getByRole("button", { name: /감성적인/ }));
    await user.click(screen.getByRole("button", { name: "4글자 이상" }));

    const result = names();
    expect(result).toHaveLength(10);
    result.forEach((name) => expect(Array.from(name).length).toBeGreaterThanOrEqual(4));
  });

  it("키워드를 넣으면 후보에 반영한다", () => {
    openNaming();
    fireEvent.change(screen.getByLabelText("꼭 넣고 싶은 단어 (선택)"), {
      target: { value: "달빛" },
    });

    const result = names();
    expect(result).toHaveLength(10);
    expect(result.some((name) => name.includes("달빛"))).toBe(true);
  });

  it("다시 뽑기를 누르면 후보가 바뀐다", async () => {
    const user = userEvent.setup();
    openNaming();
    const before = names();
    await user.click(screen.getByRole("button", { name: "다시 뽑기" }));
    const after = names();
    expect(after).toHaveLength(10);
    expect(after.join(",")).not.toBe(before.join(","));
  });

  it("마음에 드는 이름을 즐겨찾기에 저장한다", async () => {
    const user = userEvent.setup();
    openNaming();
    const first = names()[0];

    await user.click(screen.getByRole("button", { name: `${first} 즐겨찾기 추가` }));
    const stored = JSON.parse(localStorage.getItem(NAMING_FAVORITES_KEY) ?? "{}");
    expect(stored.game).toContain(first);
    expect(screen.getByRole("region", { name: "즐겨찾기한 이름" })).toHaveTextContent(first);

    await user.click(screen.getByRole("button", { name: `${first} 즐겨찾기 해제` }));
    const after = JSON.parse(localStorage.getItem(NAMING_FAVORITES_KEY) ?? "{}");
    expect(after.game).toBeUndefined();
    expect(screen.queryByRole("region", { name: "즐겨찾기한 이름" })).not.toBeInTheDocument();
  });

  it("전체 후보를 복사한다", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    openNaming();

    fireEvent.click(screen.getByRole("button", { name: /추천 이름 전체 복사/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const copied = writeText.mock.calls[0][0] as string;
    expect(copied.split(", ")).toHaveLength(10);
  });
});
