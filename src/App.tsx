import { useEffect } from "react";
import { HashRouter, Route, Routes, useLocation } from "react-router-dom";
import SiteLayout from "./components/SiteLayout";
import AboutPage from "./pages/AboutPage";
import CalcPage from "./pages/CalcPage";
import ContactPage from "./pages/ContactPage";
import CurrencyPage from "./pages/CurrencyPage";
import HubPage from "./pages/HubPage";
import NamingPage from "./pages/NamingPage";
import NotFoundPage from "./pages/NotFoundPage";
import PrivacyPage from "./pages/PrivacyPage";
import RandomPage from "./pages/RandomPage";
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

export default function App() {
  return (
    <HashRouter>
      <ScrollToTop />
      <Routes>
        <Route element={<SiteLayout />}>
          <Route path="/" element={<HubPage />} />
          <Route path="/currency" element={<CurrencyPage />} />
          <Route path="/unit" element={<UnitPage />} />
          <Route path="/calc" element={<CalcPage />} />
          <Route path="/text-count" element={<TextCountPage />} />
          <Route path="/random" element={<RandomPage />} />
          <Route path="/naming" element={<NamingPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
