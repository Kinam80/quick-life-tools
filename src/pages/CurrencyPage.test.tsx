import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { RATE_CACHE_KEY } from "../lib/storage";

const CACHED_RATES = {
  krwPerUnit: {
    KRW: 1,
    USD: 1400,
    JPY: 10,
    EUR: 1500,
    CNY: 200,
    GBP: 1800,
    AUD: 900,
    CAD: 1000,
    HKD: 180,
    SGD: 1100,
    TWD: 45,
    THB: 40,
    VND: 0.05,
    PHP: 25,
    CHF: 1600,
    MYR: 300,
    IDR: 0.1,
    NZD: 800,
  },
  source: "open.er-api.com",
  fetchedAt: Date.now(),
};

function openCurrency() {
  window.location.hash = "#/currency";
  return render(<App />);
}

function cacheRates() {
  localStorage.setItem(RATE_CACHE_KEY, JSON.stringify(CACHED_RATES));
}

async function selectCurrency(label: "보내는 통화" | "받는 통화", code: string) {
  const user = userEvent.setup();
  await user.selectOptions(screen.getByLabelText(label), code);
}

describe("환율·해외직구 계산기", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  });

  it("저장된 환율로 원화를 즉시 계산한다", async () => {
    cacheRates();
    openCurrency();

    await screen.findByText(/저장된 환율/);
    expect(screen.getByTestId("currency-converted")).toHaveTextContent("140,000");
    expect(screen.getByTestId("currency-converted")).toHaveTextContent("원");
    expect(screen.getByLabelText("환율 직접 입력")).toHaveValue("1400");
    expect(screen.getByTestId("customs-badge")).toHaveTextContent("면세 한도 내");
    expect(document.title).toContain("환율");
  });

  it("18개 통화를 자유롭게 고를 수 있다", async () => {
    cacheRates();
    openCurrency();

    const from = screen.getByLabelText("보내는 통화");
    expect(from.querySelectorAll("option")).toHaveLength(18);
    expect(screen.getByLabelText("받는 통화").querySelectorAll("option")).toHaveLength(18);
  });

  it("USD → JPY처럼 외화끼리도 바꾼다 (원화 환산도 함께)", async () => {
    cacheRates();
    openCurrency();
    await screen.findByText(/저장된 환율/);

    await selectCurrency("받는 통화", "JPY");
    expect(screen.getByTestId("currency-converted")).toHaveTextContent("14,000");
    expect(screen.getByTestId("currency-converted")).toHaveTextContent("JPY");
    expect(screen.getByTestId("currency-krw-equivalent")).toHaveTextContent("140,000원");
    // 외화 결제라 면세 한도도 그대로 확인된다
    expect(screen.getByTestId("customs-badge")).toHaveTextContent("면세 한도 내");
  });

  it("EUR → KRW와 KRW → VND도 계산한다", async () => {
    cacheRates();
    openCurrency();
    await screen.findByText(/저장된 환율/);

    await selectCurrency("보내는 통화", "EUR");
    expect(screen.getByTestId("currency-converted")).toHaveTextContent("150,000");

    await selectCurrency("보내는 통화", "KRW");
    await selectCurrency("받는 통화", "VND");
    const user = userEvent.setup();
    const input = screen.getByLabelText("바꿀 금액");
    await user.clear(input);
    await user.type(input, "10000");
    expect(screen.getByTestId("currency-converted")).toHaveTextContent("200,000");
    expect(screen.queryByTestId("customs-badge")).not.toBeInTheDocument();
  });

  it("⇅ 버튼으로 통화와 금액을 한 번에 바꾼다", async () => {
    cacheRates();
    openCurrency();
    await screen.findByText(/저장된 환율/);

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "통화 바꾸기" }));

    expect(screen.getByLabelText("보내는 통화")).toHaveValue("KRW");
    expect(screen.getByLabelText("받는 통화")).toHaveValue("USD");
    expect(screen.getByLabelText("바꿀 금액")).toHaveValue("140000");
    expect(screen.getByTestId("currency-converted")).toHaveTextContent("100");
    expect(screen.queryByTestId("customs-badge")).not.toBeInTheDocument();
  });

  it("자주 쓰는 통화 조합 칩으로 방향까지 한 번에 바꾼다", async () => {
    cacheRates();
    openCurrency();
    await screen.findByText(/저장된 환율/);

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /JPY→KRW/ }));
    expect(screen.getByLabelText("보내는 통화")).toHaveValue("JPY");
    expect(screen.getByLabelText("받는 통화")).toHaveValue("KRW");
    expect(screen.getByTestId("currency-converted")).toHaveTextContent("1,000");
    expect(screen.getByTestId("customs-badge")).toHaveTextContent("면세 한도 내");
  });

  it("같은 통화를 양쪽에 고르면 반대쪽이 자동으로 바뀐다", async () => {
    cacheRates();
    openCurrency();
    await screen.findByText(/저장된 환율/);

    await selectCurrency("받는 통화", "USD");
    expect(screen.getByLabelText("보내는 통화")).toHaveValue("KRW");
    expect(screen.getByLabelText("받는 통화")).toHaveValue("USD");
  });

  it("환율을 직접 입력해 덮어쓰고, 실시간 환율로 되돌린다", async () => {
    cacheRates();
    openCurrency();
    await screen.findByText(/저장된 환율/);

    const user = userEvent.setup();
    const rateInput = screen.getByLabelText("환율 직접 입력");
    await user.clear(rateInput);
    await user.type(rateInput, "1500");

    expect(screen.getByTestId("currency-converted")).toHaveTextContent("150,000");
    expect(screen.getByText("직접 입력")).toBeInTheDocument();
    expect(screen.getByText(/실시간 1 USD = 1,400 KRW/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "실시간 환율로 되돌리기" }));
    expect(screen.getByTestId("currency-converted")).toHaveTextContent("140,000");
    expect(screen.getByLabelText("환율 직접 입력")).toHaveValue("1400");
    expect(screen.queryByText("직접 입력")).not.toBeInTheDocument();
  });

  it("직접 입력한 환율은 외화끼리 계산과 면세 한도에도 함께 쓰인다", async () => {
    cacheRates();
    openCurrency();
    await screen.findByText(/저장된 환율/);

    await selectCurrency("받는 통화", "JPY");

    const user = userEvent.setup();
    const rateInput = screen.getByLabelText("환율 직접 입력");
    await user.clear(rateInput);
    await user.type(rateInput, "160");
    expect(screen.getByTestId("currency-converted")).toHaveTextContent("16,000");

    await user.click(screen.getByRole("button", { name: "통화 바꾸기" }));
    // 16,000 JPY → USD, 직접 입력한 1 USD = 160 JPY의 역수를 그대로 쓴다
    expect(screen.getByTestId("currency-converted")).toHaveTextContent("100");
  });

  it("면세 한도를 넘으면 경고 배지를 보여 준다", async () => {
    cacheRates();
    openCurrency();
    await screen.findByText(/저장된 환율/);

    const user = userEvent.setup();
    const input = screen.getByLabelText("바꿀 금액");
    await user.clear(input);
    await user.type(input, "300");

    expect(screen.getByTestId("currency-converted")).toHaveTextContent("420,000");
    expect(screen.getByTestId("customs-badge")).toHaveTextContent("면세 한도 초과");
    expect(screen.getByText(/관세·부가세가/)).toBeInTheDocument();
  });

  it("빠른 금액 프리셋을 누르면 금액이 바뀐다 (통화별 프리셋)", async () => {
    cacheRates();
    openCurrency();
    await screen.findByText(/저장된 환율/);

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "50" }));
    expect(screen.getByLabelText("바꿀 금액")).toHaveValue("50");

    await selectCurrency("보내는 통화", "KRW");
    await user.click(screen.getByRole("button", { name: "50,000" }));
    expect(screen.getByLabelText("바꿀 금액")).toHaveValue("50000");
  });

  it("환율을 못 받으면 내장 기본 환율로 계산하고 그 사실을 알린다", async () => {
    openCurrency();
    await waitFor(() => expect(screen.getByText(/기본값/)).toBeInTheDocument());
    expect(screen.getByTestId("currency-converted")).toHaveTextContent("132,000");
  });

  it("결과를 클립보드로 복사한다", async () => {
    cacheRates();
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
