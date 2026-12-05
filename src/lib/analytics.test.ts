import { afterEach, describe, expect, it, vi } from "vitest";
import { initAnalytics, isMeasurementId, trackPageView } from "./analytics";

const SCRIPT_ID = "qlt-ga4-script";

function cleanupGa() {
  document.getElementById(SCRIPT_ID)?.remove();
  delete (window as { dataLayer?: unknown[] }).dataLayer;
  delete (window as { gtag?: unknown }).gtag;
}

afterEach(cleanupGa);

describe("GA4 측정 ID 검사", () => {
  it("G- 로 시작하는 GA4 형식만 허용한다", () => {
    expect(isMeasurementId("G-ABC1234567")).toBe(true);
    expect(isMeasurementId(" g-abc123456 ")).toBe(true);
    expect(isMeasurementId("")).toBe(false);
    expect(isMeasurementId("   ")).toBe(false);
    expect(isMeasurementId("UA-1234-1")).toBe(false);
    expect(isMeasurementId("G-")).toBe(false);
    expect(isMeasurementId(undefined)).toBe(false);
    expect(isMeasurementId("G-12345")).toBe(false);
  });
});

describe("initAnalytics", () => {
  it("측정 ID가 없으면 스크립트를 넣지도, 요청을 보내지도 않는다", () => {
    expect(initAnalytics("")).toBe(false);
    expect(initAnalytics(undefined as unknown as string)).toBe(false);
    expect(document.getElementById(SCRIPT_ID)).toBeNull();
    expect(window.dataLayer).toBeUndefined();
  });

  it("측정 ID가 있으면 gtag.js 를 한 번만 넣고 자동 page_view 는 끈다", () => {
    expect(initAnalytics("G-TEST123456")).toBe(true);
    const scripts = document.querySelectorAll(`#${SCRIPT_ID}`);
    expect(scripts).toHaveLength(1);
    const script = scripts[0] as HTMLScriptElement;
    expect(script.src).toContain("googletagmanager.com/gtag/js?id=G-TEST123456");

    const queued = window.dataLayer ?? [];
    expect(queued.some((entry) => Array.isArray(entry) && entry[0] === "js")).toBe(true);
    expect(
      queued.some(
        (entry) =>
          Array.isArray(entry) && entry[0] === "config" && (entry[2] as { send_page_view?: boolean })?.send_page_view === false,
      ),
    ).toBe(true);

    // 다시 호출해도 스크립트가 중복되지 않는다.
    expect(initAnalytics("G-TEST123456")).toBe(true);
    expect(document.querySelectorAll(`#${SCRIPT_ID}`)).toHaveLength(1);
  });
});

describe("trackPageView", () => {
  it("설정 전에는 아무 이벤트도 보내지 않는다", () => {
    expect(trackPageView("/currency", { measurementId: "" })).toBe(false);
  });

  it("라우트 경로와 제목을 page_view 로 보낸다", () => {
    initAnalytics("G-TEST123456");
    const before = (window.dataLayer ?? []).length;
    expect(trackPageView("/currency", { title: "환율 계산", measurementId: "G-TEST123456" })).toBe(true);

    const queued = window.dataLayer ?? [];
    expect(queued).toHaveLength(before + 1);
    const event = queued[queued.length - 1] as unknown[];
    expect(event[0]).toBe("event");
    expect(event[1]).toBe("page_view");
    expect(event[2]).toMatchObject({ page_path: "/currency", page_title: "환율 계산" });
  });

  it("gtag 가 준비되지 않은 상태(스크립트 초기화 전)에는 false", () => {
    vi.resetModules();
    expect(trackPageView("/about", { measurementId: "G-TEST123456" })).toBe(false);
  });
});
