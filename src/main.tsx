import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { normalizeDeepLink } from "./lib/deeplink";
import "./styles.css";

// `/currency` 나 `?tool=currency` 로 들어온 링크를 해시 라우트로 바꿔 줍니다.
normalizeDeepLink(window.location, (url) => window.history.replaceState(null, "", url));

const container = document.getElementById("root");
if (!container) {
  throw new Error("root element not found");
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
