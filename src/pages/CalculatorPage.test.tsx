import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";

function openCalculator() {
  window.location.hash = "#/calculator";
  return render(<App />);
}

async function press(user: ReturnType<typeof userEvent.setup>, labels: string[]) {
  for (const label of labels) {
    await user.click(screen.getByRole("button", { name: label }));
  }
}

describe("계산기 화면 (/calculator)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  });

  it("허브에 계산기 카드가 있고, 계산기 화면에 숫자 키패드를 보여 준다", () => {
    window.location.hash = "#/";
    const view = render(<App />);
    expect(screen.getByTestId("tool-card-calculator")).toHaveAttribute("href", "#/calculator");
    view.unmount();

    openCalculator();
    expect(screen.getByRole("heading", { name: /계산기/ })).toBeInTheDocument();
    expect(screen.getByTestId("calc-display")).toHaveTextContent("0");
    expect(screen.getByRole("button", { name: "더하기" })).toBeInTheDocument();
    expect(document.title).toContain("간단 계산기");
  });

  it("3000+100= 를 평소처럼 계산해 3100 을 보여 준다", async () => {
    const user = userEvent.setup();
    openCalculator();
    await press(user, ["3", "0", "0", "0", "더하기", "1", "0", "0", "계산하기"]);
    expect(screen.getByTestId("calc-display")).toHaveTextContent("3100");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("0으로 나누면 안내하고 C 로 되돌린다", async () => {
    const user = userEvent.setup();
    openCalculator();
    await press(user, ["5", "나누기", "0", "계산하기"]);
    expect(screen.getByRole("alert")).toHaveTextContent("0으로 나눌 수 없어요.");
    await user.click(screen.getByRole("button", { name: "모두 지우기" }));
    expect(screen.getByTestId("calc-display")).toHaveTextContent("0");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("3000 에서 + 를 연속 세 번 누르면 숨겨진 방이 동적 import 로 열린다", async () => {
    const user = userEvent.setup();
    openCalculator();
    await press(user, ["3", "0", "0", "0", "더하기", "더하기"]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await press(user, ["더하기"]);
    const dialog = await screen.findByRole("dialog", { name: "시크릿 가든" });
    expect(within(dialog).getByRole("tab", { name: "방 만들기" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(within(dialog).getByRole("tab", { name: "방 입장" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("방 이름(ID)")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("비밀번호")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("위장 알림 끝 신호")).toHaveValue("..");
    expect(within(dialog).getByLabelText("별칭(닉네임)")).toBeInTheDocument();
  });

  it("3000+100 처럼 이어 입력하면 방이 열리지 않는다", async () => {
    const user = userEvent.setup();
    openCalculator();
    await press(user, ["3", "0", "0", "0", "더하기", "1", "0", "0"]);
    await waitFor(() => expect(screen.getByTestId("calc-display")).toHaveTextContent("100"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("[계산기로 숨기기] 를 누르면 덮개가 닫히고 계산기가 0 으로 돌아간다", async () => {
    const user = userEvent.setup();
    openCalculator();
    await press(user, ["3", "0", "0", "0", "더하기", "더하기", "더하기"]);
    const dialog = await screen.findByRole("dialog", { name: "시크릿 가든" });

    await user.click(within(dialog).getByRole("button", { name: "계산기로 숨기기" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("calc-display")).toHaveTextContent("0");
  });

  it("ESC 키로 숨겨도 0 으로 돌아간다", async () => {
    const user = userEvent.setup();
    openCalculator();
    await press(user, ["3", "0", "0", "0", "더하기", "더하기", "더하기"]);
    await screen.findByRole("dialog", { name: "시크릿 가든" });

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("calc-display")).toHaveTextContent("0");
  });

  it("탭/앱을 벗어나면(visibilitychange hidden) 자동으로 잠기고 0 으로 돌아간다", async () => {
    const user = userEvent.setup();
    openCalculator();
    await press(user, ["3", "0", "0", "0", "더하기", "더하기", "더하기"]);
    await screen.findByRole("dialog", { name: "시크릿 가든" });

    const original = Object.getOwnPropertyDescriptor(document, "visibilityState");
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByTestId("calc-display")).toHaveTextContent("0");

    if (original) Object.defineProperty(document, "visibilityState", original);
  });

  it("방 입장 탭으로 바꿀 수 있다", async () => {
    const user = userEvent.setup();
    openCalculator();
    await press(user, ["3", "0", "0", "0", "더하기", "더하기", "더하기"]);
    const dialog = await screen.findByRole("dialog", { name: "시크릿 가든" });
    await user.click(within(dialog).getByRole("tab", { name: "방 입장" }));
    expect(within(dialog).getByRole("tab", { name: "방 입장" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(within(dialog).getByRole("button", { name: "입장" })).toBeInTheDocument();
  });

  it("동적 import 가 실패하면(이미 한 번 새로고침한 뒤) 새 버전 새로고침 안내를 보여 준다", async () => {
    vi.resetModules();
    vi.doMock("../calc-extra/Overlay", () => {
      throw new Error("Failed to fetch dynamically imported module");
    });
    window.sessionStorage.setItem("calc-extra:reload-once", "1");
    try {
      const { default: FreshApp } = await import("../App");
      const user = userEvent.setup();
      window.location.hash = "#/calculator";
      render(<FreshApp />);
      await press(user, ["3", "0", "0", "0", "더하기", "더하기", "더하기"]);

      expect(await screen.findByTestId("calc-update-notice")).toHaveTextContent(
        "새 버전이 반영돼 새로고침이 필요해요.",
      );
      expect(screen.getByTestId("calc-update-reload")).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      window.sessionStorage.clear();
      vi.doUnmock("../calc-extra/Overlay");
      vi.resetModules();
    }
  });
});
