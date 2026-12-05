import { NavLink } from "react-router-dom";

const LINKS = [
  { to: "/", label: "도구", end: true },
  { to: "/about", label: "사이트 소개" },
  { to: "/contact", label: "문의" },
  { to: "/privacy", label: "개인정보" },
];

export default function SiteNav() {
  return (
    <header className="site-nav">
      <NavLink className="site-brand" to="/" aria-label="퀵생활도구 홈">
        <span className="site-brand-mark" aria-hidden="true">
          ⚡
        </span>
        <span className="site-brand-name">퀵생활도구</span>
      </NavLink>
      <nav className="site-nav-links" aria-label="사이트 안내">
        {LINKS.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.end}
            className={({ isActive }) => `site-nav-link ${isActive ? "is-active" : ""}`.trim()}
          >
            {link.label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
