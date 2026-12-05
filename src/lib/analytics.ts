/**
 * Google Analytics 4 (GA4) 연동 — 비용 0원 방문 통계.
 *
 * - `VITE_GA_MEASUREMENT_ID`(예: G-XXXXXXXXXX)가 설정된 빌드에서만 gtag.js 를 불러옵니다.
 *   값이 비어 있으면 스크립트를 전혀 넣지 않고, 어떤 요청도 보내지 않습니다.
 * - 이 앱은 HashRouter 라서 브라우저가 라우트 이동을 새 페이지로 보지 않습니다.
 *   그래서 GA4 의 자동 page_view(send_page_view)를 끄고, 라우트가 바뀔 때마다 직접
 *   page_view 이벤트를 보내 방문자·페이지별 조회가 정확히 집계되게 합니다.
 */

const GA_SCRIPT_ID = "qlt-ga4-script";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/** GA4 측정 ID 형식(G- 로 시작)인지 확인합니다. 잘못된 값이면 아무것도 하지 않습니다. */
export function isMeasurementId(value: string | null | undefined): boolean {
  return typeof value === "string" && /^G-[A-Z0-9]{6,}$/i.test(value.trim());
}

/** 빌드 시 주입된 측정 ID (없으면 빈 문자열) */
export const GA_MEASUREMENT_ID: string = (import.meta.env.VITE_GA_MEASUREMENT_ID ?? "").trim();

/** 통계 화면에 "연결됨/미설정"을 표시할 때 씁니다. */
export function gaStatus(id: string = GA_MEASUREMENT_ID): { configured: boolean; id: string } {
  return { configured: isMeasurementId(id), id: id.trim() };
}

/**
 * gtag.js 를 한 번만 불러오고 기본 설정을 넣습니다.
 * @returns 실제로 GA4 를 사용할 수 있으면 true
 */
export function initAnalytics(measurementId: string = GA_MEASUREMENT_ID): boolean {
  if (typeof document === "undefined" || typeof window === "undefined") return false;
  if (!isMeasurementId(measurementId)) return false;

  const id = measurementId.trim();
  if (document.getElementById(GA_SCRIPT_ID)) return true;

  window.dataLayer = window.dataLayer ?? [];
  // gtag.js 공식 스니펫과 같은 큐 함수: 스크립트가 늦게 와도 이벤트가 유실되지 않습니다.
  window.gtag =
    window.gtag ??
    function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };

  window.gtag("js", new Date());
  // 자동 page_view 는 끄고 trackPageView 로 라우트마다 직접 보냅니다.
  window.gtag("config", id, { send_page_view: false });

  const script = document.createElement("script");
  script.id = GA_SCRIPT_ID;
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(script);
  return true;
}

/**
 * SPA 라우트 이동을 GA4 page_view 로 보냅니다.
 * GA4 보고서에서 읽기 쉽도록 page_path 는 해시를 뺀 라우트 경로(`/currency`)로 보냅니다.
 */
export function trackPageView(
  routePath: string,
  options: { title?: string; measurementId?: string } = {},
): boolean {
  if (typeof window === "undefined") return false;
  const id = options.measurementId ?? GA_MEASUREMENT_ID;
  if (!isMeasurementId(id)) return false;
  if (typeof window.gtag !== "function") return false;

  const href = typeof window.location !== "undefined" ? window.location.href : undefined;
  const title = options.title ?? (typeof document !== "undefined" ? document.title : undefined);

  window.gtag("event", "page_view", {
    page_path: routePath,
    page_title: title,
    page_location: href,
  });
  return true;
}
