import type { ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdSlot from "./AdSlot";
import { resetAdManagerForTest } from "../lib/adManager";

function renderSlot(node: ReactNode) {
  return render(<MemoryRouter>{node}</MemoryRouter>);
}

describe("광고 슬롯", () => {
  beforeEach(() => {
    resetAdManagerForTest();
    delete (window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle;
  });

  it("off(기본) 모드에서는 아무것도 그리지 않는다", () => {
    const { container } = renderSlot(
      <AdSlot placement="hub" config={{ mode: "off", clientId: null, slotId: null }} />,
    );
    expect(screen.queryByTestId("ad-slot")).not.toBeInTheDocument();
    expect(container.innerHTML).toBe("");
  });

  it("mock 모드에서는 광고가 아닌 자체 도구 추천 카드를 보여 준다", () => {
    renderSlot(<AdSlot placement="hub" config={{ mode: "mock", clientId: null, slotId: null }} />);
    const slot = screen.getByTestId("ad-slot");
    expect(slot).toHaveTextContent("함께 보기");
    expect(slot).toHaveTextContent("메뉴 고민 끝");
    expect(slot.querySelector("a")).toHaveAttribute("href", "/random");
  });

  it("adsense 스크립트가 실패하면 빈 공간 없이 사라진다", async () => {
    const loader = vi.fn().mockResolvedValue(false);
    const { container } = renderSlot(
      <AdSlot
        placement="calc"
        config={{ mode: "adsense", clientId: "ca-pub-123", slotId: "456" }}
        loader={loader}
      />,
    );

    await waitFor(() => expect(loader).toHaveBeenCalledWith("ca-pub-123"));
    await waitFor(() => expect(screen.queryByTestId("ad-slot")).not.toBeInTheDocument());
    expect(container.innerHTML).toBe("");
  });

  it("adsense 스크립트가 로드되면 광고 슬롯을 그린다", async () => {
    (window as unknown as { adsbygoogle: unknown[] }).adsbygoogle = [];
    const loader = vi.fn().mockResolvedValue(true);
    renderSlot(
      <AdSlot
        placement="random"
        config={{ mode: "adsense", clientId: "ca-pub-123", slotId: "789" }}
        loader={loader}
      />,
    );

    const slot = await screen.findByTestId("ad-slot");
    expect(slot.querySelector("ins.adsbygoogle")).toHaveAttribute("data-ad-slot", "789");
    expect((window as unknown as { adsbygoogle: unknown[] }).adsbygoogle).toHaveLength(1);
  });
});
