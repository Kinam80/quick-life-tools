import { Link } from "react-router-dom";
import { SITE_NAME } from "../lib/seo";

export default function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer">
      <nav className="site-footer-links" aria-label="사이트 정책 및 안내">
        <Link to="/about">사이트 소개</Link>
        <Link to="/contact">문의 안내</Link>
        <Link to="/privacy">개인정보처리방침</Link>
        <Link to="/stats">이용 통계</Link>
      </nav>
      <p className="site-footer-note">
        {SITE_NAME}는 회원가입·설치 없이 쓰는 무료 생활 계산 도구 6종입니다. 입력한 금액·글·이름은
        서버로 보내지 않고 브라우저에서만 계산합니다.
      </p>
      <p className="site-footer-note">
        환율은 무료 공개 API에서 받아오며, 광고가 표시되는 경우 Google AdSense를 통해 제공됩니다.
        자세한 내용은 <Link to="/privacy">개인정보처리방침</Link>을 확인해 주세요.
      </p>
      <p className="site-footer-copy">© {year} {SITE_NAME}</p>
    </footer>
  );
}
