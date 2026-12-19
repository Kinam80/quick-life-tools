import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { RECENT_TOOLS_KEY } from "./lib/storage";

function open(route: string) {
  window.location.hash = route;
  return render(<App />);
}

describe("메인 허브", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  });

  it("7개 도구 카드와 브랜드를 보여 준다", () => {
    open("#/");
    expect(screen.getByRole("heading", { name: "퀵생활도구" })).toBeInTheDocument();
    expect(screen.getAllByTestId(/^tool-card-/)).toHaveLength(7);
    expect(screen.getByText("로그인·설치 없이, 3초면 끝")).toBeInTheDocument();
    expect(screen.getAllByText("3초 해결", { selector: ".tool-card-badge" })).toHaveLength(7);
    expect(document.title).toContain("퀵생활도구");
  });

  it("검색어로 도구를 즉시 거른다", async () => {
    const user = userEvent.setup();
    open("#/");
    const search = screen.getByRole("searchbox", { name: "도구 검색" });

    await user.type(search, "환율");
    expect(screen.getAllByTestId(/^tool-card-/)).toHaveLength(1);
    expect(screen.getByTestId("tool-card-currency")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "검색 결과 1개" })).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "없는도구");
    expect(screen.queryAllByTestId(/^tool-card-/)).toHaveLength(0);
    expect(screen.getByText(/에 맞는 도구가 없어요/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "전체 도구 보기" }));
    expect(screen.getAllByTestId(/^tool-card-/)).toHaveLength(7);
  });

  it("최근 사용한 도구를 최대 3개까지 보여 준다", () => {
    localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(["calc", "unit", "random", "naming"]));
    open("#/");
    const recent = screen.getByRole("region", { name: "최근 사용한 도구" });
    expect(within(recent).getAllByRole("link")).toHaveLength(3);
    expect(within(recent).getByText(/정산·퍼센트/)).toBeInTheDocument();
  });

  it("승인 전에는 광고 영역을 그리지 않고 입력을 가리지도 않는다", () => {
    open("#/");
    expect(screen.queryByTestId("ad-slot")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("도구를 목적별로 묶어 보여 주고 활용 팁·FAQ를 제공한다", () => {
    open("#/");
    expect(screen.getByRole("heading", { name: "금융·계산" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "변환·텍스트" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "결정·재미" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "이렇게 쓰면 더 빨라요" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "자주 묻는 질문" })).toBeInTheDocument();
    expect(screen.getByText("회원가입이나 로그인이 필요한가요?")).toBeInTheDocument();
  });
});

describe("사이트 안내", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  });

  it("모든 화면에 상단 네비게이션과 푸터가 있다", () => {
    open("#/unit");
    const nav = screen.getByRole("navigation", { name: "사이트 안내" });
    expect(within(nav).getByRole("link", { name: "사이트 소개" })).toHaveAttribute("href", "#/about");
    expect(within(nav).getByRole("link", { name: "문의" })).toHaveAttribute("href", "#/contact");
    expect(within(nav).getByRole("link", { name: "개인정보" })).toHaveAttribute("href", "#/privacy");

    const footer = screen.getByRole("navigation", { name: "사이트 정책 및 안내" });
    expect(within(footer).getByRole("link", { name: "개인정보처리방침" })).toHaveAttribute(
      "href",
      "#/privacy",
    );
  });

  it("안내 페이지마다 제목과 설명을 바꾼다", () => {
    const cases: { hash: string; title: string; heading: string }[] = [
      { hash: "#/about", title: "사이트 소개", heading: "퀵생활도구" },
      { hash: "#/privacy", title: "개인정보처리방침", heading: "개인정보처리방침" },
      { hash: "#/contact", title: "문의 안내", heading: "문의 안내" },
    ];
    for (const item of cases) {
      const view = open(item.hash);
      expect(document.title).toContain(item.title);
      expect(screen.getByRole("heading", { level: 1, name: item.heading })).toBeInTheDocument();
      view.unmount();
    }
  });
});

describe("라우팅과 SEO", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  });

  it("도구 경로마다 제목·설명·도구 화면을 바꾼다", async () => {
    const cases: { hash: string; title: string; heading: string }[] = [
      { hash: "#/calculator", title: "간단 계산기", heading: "계산기" },
      { hash: "#/unit", title: "생활 단위 변환기", heading: "단위 변환" },
      { hash: "#/calc", title: "모임 정산", heading: "정산·퍼센트" },
      { hash: "#/text-count", title: "글자 수", heading: "글자 수" },
      { hash: "#/random", title: "랜덤 뽑기", heading: "랜덤 뽑기" },
      { hash: "#/naming", title: "이름·닉네임", heading: "이름 조합" },
    ];

    for (const item of cases) {
      const view = open(item.hash);
      await waitFor(() => expect(document.title).toContain(item.title));
      expect(screen.getByRole("heading", { name: new RegExp(item.heading) })).toBeInTheDocument();
      const description = document.querySelector('meta[name="description"]');
      expect(description?.getAttribute("content")).toBeTruthy();
      view.unmount();
    }
  });

  it("없는 주소는 안내 화면을 보여 준다", () => {
    open("#/does-not-exist");
    expect(screen.getByRole("heading", { name: "페이지를 찾을 수 없어요" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "홈으로 가기" })).toHaveAttribute("href", "#/");
  });

  it("도구 결과 아래에서 다음 도구를 추천한다", () => {
    open("#/unit");
    const link = screen.getByTestId("cross-tool-link");
    expect(link).toHaveAttribute("href", "#/currency");
    expect(link).toHaveTextContent("해외직구 환율 보기");
  });

  it("도구를 열면 최근 사용에 기록된다", () => {
    open("#/calc");
    expect(JSON.parse(localStorage.getItem(RECENT_TOOLS_KEY) ?? "[]")).toEqual(["calc"]);
  });
});
