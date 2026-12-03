import { useEffect } from "react";
import { HashRouter, Route, Routes, useLocation } from "react-router-dom";
import CalcPage from "./pages/CalcPage";
import CurrencyPage from "./pages/CurrencyPage";
import HubPage from "./pages/HubPage";
import NamingPage from "./pages/NamingPage";
import NotFoundPage from "./pages/NotFoundPage";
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
        <Route path="/" element={<HubPage />} />
        <Route path="/currency" element={<CurrencyPage />} />
        <Route path="/unit" element={<UnitPage />} />
        <Route path="/calc" element={<CalcPage />} />
        <Route path="/text-count" element={<TextCountPage />} />
        <Route path="/random" element={<RandomPage />} />
        <Route path="/naming" element={<NamingPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </HashRouter>
  );
}
