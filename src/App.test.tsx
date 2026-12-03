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

  it("6개 도구 카드와 브랜드를 보여 준다", () => {
    open("#/");
    expect(screen.getByRole("heading", { name: "퀵생활도구" })).toBeInTheDocument();
    expect(screen.getAllByTestId(/^tool-card-/)).toHaveLength(6);
    expect(screen.getByText("로그인·설치 없이, 3초면 끝")).toBeInTheDocument();
    expect(screen.getAllByText("3초 해결", { selector: ".tool-card-badge" })).toHaveLength(6);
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
    expect(screen.getAllByTestId(/^tool-card-/)).toHaveLength(6);
  });

  it("최근 사용한 도구를 최대 3개까지 보여 준다", () => {
    localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(["calc", "unit", "random", "naming"]));
    open("#/");
    const recent = screen.getByRole("region", { name: "최근 사용한 도구" });
    expect(within(recent).getAllByRole("link")).toHaveLength(3);
    expect(within(recent).getByText(/정산·퍼센트/)).toBeInTheDocument();
  });

  it("허브 하단에만 광고가 있고 입력을 가리지 않는다", () => {
    open("#/");
    expect(screen.getByTestId("ad-slot")).toHaveAttribute("aria-label", "광고");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("라우팅과 SEO", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  });

  it("도구 경로마다 제목·설명·도구 화면을 바꾼다", async () => {
    const cases: { hash: string; title: string; heading: string }[] = [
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
