import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { initAnalytics } from "./lib/analytics";
import { normalizeDeepLink } from "./lib/deeplink";
import { hitVisitOncePerSession, recordOpen } from "./lib/visits";
import "./styles.css";

// `/currency` 나 `?tool=currency` 로 들어온 링크를 해시 라우트로 바꿔 줍니다.
normalizeDeepLink(window.location, (url) => window.history.replaceState(null, "", url));

// 방문 통계: GA4 는 측정 ID가 설정된 빌드에서만 켜지고, 이 브라우저 기록은 항상 남습니다.
initAnalytics();
recordOpen();
// 누적 방문 카운터는 브라우저 세션마다 1회만. 실패해도 앱 동작에는 영향이 없습니다.
void hitVisitOncePerSession();

// PWA: 날씨 알림용 서비스 워커 등록 (실패해도 앱 동작에는 영향이 없습니다)
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* 서비스 워커를 붙이지 못해도 사이트는 그대로 동작 */
    });
  });
}

const container = document.getElementById("root");
if (!container) {
  throw new Error("root element not found");
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
