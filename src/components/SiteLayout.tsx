import { Outlet } from "react-router-dom";
import SiteFooter from "./SiteFooter";
import SiteNav from "./SiteNav";

/** 모든 화면 공통: 상단 안내 네비게이션 + 본문 + 하단 푸터 */
export default function SiteLayout() {
  return (
    <div className="site">
      <SiteNav />
      <main id="main" className="site-main">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  );
}
