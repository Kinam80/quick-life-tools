import { describe, expect, it } from "vitest";
import { resolveAdConfig, shouldRenderAd } from "../lib/adManager";

describe("광고 설정", () => {
  it("기본값은 mock 이고 실제 광고를 요청하지 않는다", () => {
    expect(resolveAdConfig({})).toEqual({ mode: "mock", clientId: null, slotId: null });
    expect(resolveAdConfig({ VITE_AD_MODE: "MOCK" }).mode).toBe("mock");
  });

  it("adsense 모드에 클라이언트 ID가 있으면 adsense", () => {
    const config = resolveAdConfig({
      VITE_AD_MODE: "adsense",
      VITE_ADSENSE_CLIENT: "ca-pub-123",
      VITE_ADSENSE_SLOT: "456",
    });
    expect(config).toEqual({
      mode: "adsense",
      clientId: "ca-pub-123",
      slotId: "456",
    });
  });

  it("adsense 인데 클라이언트 ID가 없으면 mock 으로 내려간다", () => {
    const config = resolveAdConfig({ VITE_AD_MODE: "adsense", VITE_ADSENSE_CLIENT: "  " });
    expect(config.mode).toBe("mock");
    expect(config.fallbackFrom).toBe("adsense");
  });

  it("로드 실패 상태에서는 슬롯을 그리지 않는다", () => {
    expect(shouldRenderAd("ready")).toBe(true);
    expect(shouldRenderAd("loading")).toBe(false);
    expect(shouldRenderAd("failed")).toBe(false);
  });
});
