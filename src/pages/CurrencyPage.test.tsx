import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { RATE_CACHE_KEY } from "../lib/storage";

const CACHED_RATES = {
  krwPerUnit: { USD: 1400, JPY: 9.5, EUR: 1500, CNY: 195 },
  source: "fawazahmed0",
  fetchedAt: Date.now(),
};

function openCurrency() {
  window.location.hash = "#/currency";
  return render(<App />);
}

describe("환율·해외직구 계산기", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  });

  it("저장된 환율로 원화를 즉시 계산한다", async () => {
    localStorage.setItem(RATE_CACHE_KEY, JSON.stringify(CACHED_RATES));
    openCurrency();

    await screen.findByText(/저장된 환율/);
    expect(screen.getByTestId("currency-krw")).toHaveTextContent("140,000");
    expect(screen.getByText(/1단위 =/)).toHaveTextContent("1,400원");
    expect(screen.getByTestId("customs-badge")).toHaveTextContent("면세 한도 내");
    expect(document.title).toContain("환율");
  });

  it("면세 한도를 넘으면 경고 배지를 보여 준다", async () => {
    localStorage.setItem(RATE_CACHE_KEY, JSON.stringify(CACHED_RATES));
    const user = userEvent.setup();
    openCurrency();
    await screen.findByText(/저장된 환율/);

    const input = screen.getByLabelText("바꿀 금액");
    await user.clear(input);
    await user.type(input, "300");

    expect(screen.getByTestId("currency-krw")).toHaveTextContent("420,000");
    expect(screen.getByTestId("customs-badge")).toHaveTextContent("면세 한도 초과");
    expect(screen.getByText(/관세·부가세가/)).toBeInTheDocument();
  });

  it("빠른 금액 프리셋을 누르면 금액이 바뀐다", async () => {
    localStorage.setItem(RATE_CACHE_KEY, JSON.stringify(CACHED_RATES));
    const user = userEvent.setup();
    openCurrency();
    await screen.findByText(/저장된 환율/);

    await user.click(screen.getByRole("button", { name: "50" }));
    expect(screen.getByTestId("currency-krw")).toHaveTextContent("70,000");
  });

  it("통화를 바꾸면 해당 통화 환율과 $150 한도를 적용한다", async () => {
    localStorage.setItem(RATE_CACHE_KEY, JSON.stringify(CACHED_RATES));
    const user = userEvent.setup();
    openCurrency();
    await screen.findByText(/저장된 환율/);

    await user.click(screen.getByRole("button", { name: /EUR/ }));
    expect(screen.getByTestId("currency-krw")).toHaveTextContent("150,000");
    expect(screen.getByText(/일반·기타 국가/)).toBeInTheDocument();

    const input = screen.getByLabelText("바꿀 금액");
    await user.clear(input);
    await user.type(input, "150");
    expect(screen.getByTestId("customs-badge")).toHaveTextContent("면세 한도 초과");
  });

  it("환율을 못 받으면 내장 기본 환율로 계산하고 그 사실을 알린다", async () => {
    openCurrency();
    await waitFor(() => expect(screen.getByText(/기본값/)).toBeInTheDocument());
    expect(screen.getByTestId("currency-krw")).toHaveTextContent("138,000");
    expect(screen.getByText(/최신 환율|기본값/)).toBeInTheDocument();
  });

  it("결과를 클립보드로 복사한다", async () => {
    localStorage.setItem(RATE_CACHE_KEY, JSON.stringify(CACHED_RATES));
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    openCurrency();
    await screen.findByText(/저장된 환율/);

    fireEvent.click(screen.getByRole("button", { name: /환율 계산 결과 복사/ }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining("100 USD = 140,000원")),
    );
    expect(screen.getByTestId("copy-button")).toHaveTextContent("복사됨");
  });
});
