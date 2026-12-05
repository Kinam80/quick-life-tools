import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { CONTACT_EMAIL } from "../lib/site";

function open(route: string) {
  window.location.hash = route;
  return render(<App />);
}

describe("이용 통계 화면", () => {
  it("집계 서버에서 받은 실제 누적 방문 수를 그대로 보여 준다", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ value: 1234 }) });
    vi.stubGlobal("fetch", fetchMock);

    open("#/stats");
    await waitFor(() => expect(screen.getByTestId("visit-total")).toHaveTextContent("1,234"));
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/get/"),
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("집계에 실패하면 숫자 대신 안내를 보여 준다 (가짜 숫자 없음)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    open("#/stats");
    await waitFor(() => expect(screen.getByTestId("visit-total-empty")).toBeInTheDocument());
    expect(document.title).toContain("이용 통계");
    expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toContain("noindex");
  });

  it("이 브라우저 기록과 GA4 안내를 함께 보여 준다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    open("#/stats");
    await waitFor(() => expect(screen.getByTestId("visit-total-empty")).toBeInTheDocument());
    expect(screen.getByTestId("stat-opens")).toHaveTextContent("0회");
    expect(screen.getByRole("heading", { name: "3. 전체 방문자 분석 (GA4)" })).toBeInTheDocument();
    expect(screen.getByText("VITE_GA_MEASUREMENT_ID=G-XXXXXXXXXX")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "이 기기 기록 지우기" })).toBeInTheDocument();
  });
});

describe("문의 이메일", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  });

  it("문의 안내에 실제 이메일 주소가 mailto 로 연결된다", () => {
    open("#/contact");
    expect(screen.getByRole("link", { name: "이메일로 문의하기" })).toHaveAttribute(
      "href",
      `mailto:${CONTACT_EMAIL}`,
    );
    expect(screen.getByRole("link", { name: CONTACT_EMAIL })).toHaveAttribute(
      "href",
      `mailto:${CONTACT_EMAIL}`,
    );
    expect(CONTACT_EMAIL).toBe("hancum2@gmail.com");
  });

  it("개인정보처리방침의 문의 항목에도 같은 이메일이 있다", () => {
    open("#/privacy");
    expect(screen.getByRole("link", { name: CONTACT_EMAIL })).toHaveAttribute(
      "href",
      `mailto:${CONTACT_EMAIL}`,
    );
  });
});
