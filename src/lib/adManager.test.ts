import { describe, expect, it } from "vitest";
import { resolveAdConfig, shouldRenderAd } from "../lib/adManager";

describe("광고 설정", () => {
  it("기본값(미설정)은 광고를 끄고 아무 자리도 남기지 않는다", () => {
    expect(resolveAdConfig({})).toEqual({ mode: "off", clientId: null, slotId: null });
    expect(resolveAdConfig({ VITE_AD_MODE: "" }).mode).toBe("off");
    expect(resolveAdConfig({ VITE_AD_MODE: "nope" }).mode).toBe("off");
  });

  it("mock 은 개발용으로 직접 켰을 때만 동작한다", () => {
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

  it("adsense 인데 클라이언트 ID가 없으면 광고를 끈다 (승인 전)", () => {
    const config = resolveAdConfig({ VITE_AD_MODE: "adsense", VITE_ADSENSE_CLIENT: "  " });
    expect(config.mode).toBe("off");
    expect(config.fallbackFrom).toBe("adsense");
  });

  it("로드 실패 상태에서는 슬롯을 그리지 않는다", () => {
    expect(shouldRenderAd("ready")).toBe(true);
    expect(shouldRenderAd("failed")).toBe(false);
  });
});
