import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import App from "../App";
import { TOOL_GUIDES } from "../lib/toolGuides";

function open(route: string) {
  window.location.hash = route;
  return render(<App />);
}

describe("도구 안내 블록", () => {
  it("7개 도구 화면 모두 무엇인지·이용법·기준을 설명한다", () => {
    const routes: { hash: string; guide: keyof typeof TOOL_GUIDES }[] = [
      { hash: "#/calculator", guide: "calculator" },
      { hash: "#/currency", guide: "currency" },
      { hash: "#/unit", guide: "unit" },
      { hash: "#/calc", guide: "calc" },
      { hash: "#/text-count", guide: "text-count" },
      { hash: "#/random", guide: "random" },
      { hash: "#/naming", guide: "naming" },
    ];

    for (const item of routes) {
      const view = open(item.hash);
      const guide = screen.getByTestId("tool-guide");
      expect(within(guide).getByRole("heading", { name: "이 기능은 무엇인가요?" })).toBeInTheDocument();
      expect(within(guide).getByRole("heading", { name: "어떻게 이용하나요?" })).toBeInTheDocument();
      expect(
        within(guide).getByRole("heading", { name: /(계산|변환) 기준 및 주의사항/ }),
      ).toBeInTheDocument();
      expect(guide.querySelectorAll("p").length).toBeGreaterThanOrEqual(6);
      expect(TOOL_GUIDES[item.guide].length).toBe(3);
      view.unmount();
    }
  });
});

describe("사이트 안내 페이지", () => {
  it("사이트 소개는 7개 도구와 운영 원칙을 설명한다", () => {
    open("#/about");
    expect(document.title).toContain("사이트 소개");
    expect(screen.getByRole("heading", { level: 1, name: "퀵생활도구" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "무엇을 할 수 있나요?" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "이런 원칙으로 만들었습니다" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /환율 계산/ }).length).toBeGreaterThan(0);
    const description = document.querySelector('meta[name="description"]');
    expect(description?.getAttribute("content")).toContain("생활 계산 도구");
    // 없는 사업자 정보를 지어내지 않는다
    expect(screen.queryByText(/사업자등록번호\s*[:：]?\s*\d/)).not.toBeInTheDocument();
  });

  it("개인정보처리방침은 실제 저장 키와 광고 쿠키를 알린다", () => {
    open("#/privacy");
    expect(screen.getByRole("heading", { level: 1, name: "개인정보처리방침" })).toBeInTheDocument();
    expect(screen.getByText("qlt:recent:v1")).toBeInTheDocument();
    expect(screen.getByText("qlt:naming:favorites:v1")).toBeInTheDocument();
    expect(screen.getByText("qlt:fx:cache:v1")).toBeInTheDocument();
    expect(screen.getAllByText(/Google AdSense/).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /policies\.google\.com/ })).toHaveAttribute(
      "href",
      "https://policies.google.com/technologies/ads",
    );
    expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe(
      "index, follow",
    );
  });

  it("문의 안내는 실제로 열 수 있는 창구(이메일·이슈)를 안내한다", () => {
    open("#/contact");
    expect(screen.getByRole("heading", { level: 1, name: "문의 안내" })).toBeInTheDocument();

    const mail = screen.getByRole("link", { name: "이메일로 문의하기" });
    expect(mail).toHaveAttribute("href", "mailto:hancum2@gmail.com");

    const cta = screen.getByRole("link", { name: /공개 이슈 게시판에 남기기/ });
    expect(cta).toHaveAttribute("href", "https://github.com/Kinam80/quick-life-tools/issues");
    expect(cta).toHaveAttribute("target", "_blank");
    expect(screen.getByText(/개인정보를 수집하지 않습니다/)).toBeInTheDocument();
  });

  it("없는 주소는 noindex 안내 화면을 보여 준다", () => {
    open("#/nope");
    expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe(
      "noindex, follow",
    );
    expect(screen.getByRole("heading", { name: "페이지를 찾을 수 없어요" })).toBeInTheDocument();
  });
});

describe("입력 오류 안내", () => {
  it("단위 변환기에 숫자가 아닌 값을 넣으면 안내하고, 초기화로 되돌린다", async () => {
    const user = userEvent.setup();
    open("#/unit");
    const input = screen.getByLabelText("변환 전");
    await user.clear(input);
    await user.type(input, "열평");

    expect(screen.getByRole("alert")).toHaveTextContent("숫자만 입력해 주세요");
    expect(input).toHaveAttribute("aria-invalid", "true");

    await user.click(screen.getByRole("button", { name: "초기화" }));
    expect(screen.getByLabelText("변환 전")).toHaveValue("10");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("정산 계산기에 숫자가 아닌 금액을 넣으면 안내한다", async () => {
    const user = userEvent.setup();
    open("#/calc");
    const input = screen.getByLabelText("총 금액");
    await user.clear(input);
    await user.type(input, "팔만원");

    expect(await screen.findByRole("alert")).toHaveTextContent("숫자만 입력해 주세요.");
  });

  it("환율 직접 입력이 0이면 실시간 환율로 계산 중임을 알린다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const user = userEvent.setup();
    open("#/currency");
    const rateInput = screen.getByLabelText("환율 직접 입력");
    await user.clear(rateInput);
    await user.type(rateInput, "0");

    expect(await screen.findByRole("alert")).toHaveTextContent("0보다 큰 값");
    expect(screen.getByRole("button", { name: "실시간 환율로 되돌리기" })).toBeInTheDocument();
  });
});
