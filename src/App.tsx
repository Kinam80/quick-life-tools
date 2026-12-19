import { useEffect } from "react";
import { HashRouter, Route, Routes, useLocation } from "react-router-dom";
import SiteLayout from "./components/SiteLayout";
import { trackPageView } from "./lib/analytics";
import { recordRoute } from "./lib/visits";
import AboutPage from "./pages/AboutPage";
import CalcPage from "./pages/CalcPage";
import CalculatorPage from "./pages/CalculatorPage";
import ContactPage from "./pages/ContactPage";
import CurrencyPage from "./pages/CurrencyPage";
import HubPage from "./pages/HubPage";
import NamingPage from "./pages/NamingPage";
import NotFoundPage from "./pages/NotFoundPage";
import PrivacyPage from "./pages/PrivacyPage";
import RandomPage from "./pages/RandomPage";
import StatsPage from "./pages/StatsPage";
import TextCountPage from "./pages/TextCountPage";
import UnitPage from "./pages/UnitPage";

function ScrollToTop() {
  const location = useLocation();
  useEffect(() => {
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [location.pathname]);
  return null;
}

/**
 * 라우트 이동마다 방문을 기록합니다.
 * - GA4 측정 ID가 설정된 빌드에서는 page_view 이벤트를 보냅니다.
 * - 설정이 없어도 이 브라우저의 이용 기록(qlt:stats:v1)만 남습니다.
 */
function RouteAnalytics() {
  const location = useLocation();
  useEffect(() => {
    const route = `${location.pathname}${location.search}`;
    recordRoute(route);
    // 각 화면의 제목·설명(usePageMeta)이 적용된 다음에 보내야 page_title 이 맞습니다.
    const timer = window.setTimeout(() => {
      trackPageView(route);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [location.pathname, location.search]);
  return null;
}

export default function App() {
  return (
    <HashRouter>
      <ScrollToTop />
      <RouteAnalytics />
      <Routes>
        <Route element={<SiteLayout />}>
          <Route path="/" element={<HubPage />} />
          <Route path="/calculator" element={<CalculatorPage />} />
          <Route path="/currency" element={<CurrencyPage />} />
          <Route path="/unit" element={<UnitPage />} />
          <Route path="/calc" element={<CalcPage />} />
          <Route path="/text-count" element={<TextCountPage />} />
          <Route path="/random" element={<RandomPage />} />
          <Route path="/naming" element={<NamingPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
