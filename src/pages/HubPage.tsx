import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AdSlot from "../components/AdSlot";
import { filterTools, TOOL_MAP, TOOLS } from "../lib/tools";
import { loadRecentTools } from "../lib/storage";
import { usePageMeta, SITE_DESCRIPTION, SITE_TITLE } from "../lib/seo";

export default function HubPage() {
  usePageMeta({ title: SITE_TITLE, description: SITE_DESCRIPTION });
  const [query, setQuery] = useState("");
  const recent = useMemo(() => loadRecentTools(), []);
  const results = useMemo(() => filterTools(query), [query]);
  const searching = query.trim().length > 0;

  return (
    <div className="page hub">
      <header className="hub-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            ⚡
          </span>
          <div>
            <h1 className="brand-name">퀵생활도구</h1>
            <p className="brand-sub">로그인·설치 없이, 3초면 끝</p>
          </div>
        </div>
      </header>

      <div className="search-box">
        <span className="search-icon" aria-hidden="true">
          🔍
        </span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="도구 검색 (환율, 평수, 더치페이…)"
          aria-label="도구 검색"
          autoComplete="off"
        />
        {searching ? (
          <button
            type="button"
            className="search-clear"
            aria-label="검색어 지우기"
            onClick={() => setQuery("")}
          >
            ✕
          </button>
        ) : null}
      </div>

      {recent.length > 0 && !searching ? (
        <section className="recent" aria-label="최근 사용한 도구">
          <span className="recent-label">최근 사용</span>
          <div className="recent-chips">
            {recent.map((id) => {
              const tool = TOOL_MAP[id];
              return (
                <Link key={id} className="chip recent-chip" to={tool.path}>
                  <span aria-hidden="true">{tool.icon}</span> {tool.shortTitle}
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      <section aria-label="생활 도구 6종" aria-live="polite">
        <div className="section-head">
          <h2>{searching ? `검색 결과 ${results.length}개` : "오늘 쓸 도구"}</h2>
          {!searching ? <span className="section-note">전부 무료 · 전부 즉시</span> : null}
        </div>

        {results.length === 0 ? (
          <div className="empty-state">
            <p className="empty-emoji" aria-hidden="true">
              🔎
            </p>
            <p>
              <strong>&lsquo;{query.trim()}&rsquo;</strong>에 맞는 도구가 없어요.
            </p>
            <p className="empty-hint">환율 · 평수 · 더치페이 · 글자수 · 랜덤 · 닉네임으로 검색해 보세요.</p>
            <button type="button" className="button ghost" onClick={() => setQuery("")}>
              전체 도구 보기
            </button>
          </div>
        ) : (
          <div className="tool-grid">
            {results.map((tool) => (
              <Link
                key={tool.id}
                to={tool.path}
                className="tool-card"
                data-testid={`tool-card-${tool.id}`}
                style={{ ["--accent" as string]: tool.accent }}
              >
                <span className="tool-card-icon" aria-hidden="true">
                  {tool.icon}
                </span>
                <span className="tool-card-badge">3초 해결</span>
                <strong className="tool-card-title">{tool.shortTitle}</strong>
                <span className="tool-card-tagline">{tool.tagline}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <AdSlot placement="hub" />

      <footer className="hub-footer">
        <p>모든 계산은 내 기기에서만 이루어져요. 입력한 내용은 서버로 보내지 않습니다.</p>
        <p className="hub-footer-tools">{TOOLS.length}가지 도구 · 회원가입 없음 · 광고는 결과 아래에만</p>
      </footer>
    </div>
  );
}
