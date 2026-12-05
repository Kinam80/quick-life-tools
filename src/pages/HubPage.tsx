import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AdSlot from "../components/AdSlot";
import { filterTools, TOOL_GROUPS, TOOL_MAP, TOOLS, type ToolMeta } from "../lib/tools";
import { loadRecentTools } from "../lib/storage";
import { usePageMeta, SITE_DESCRIPTION, SITE_TITLE } from "../lib/seo";

const TIPS = [
  {
    title: "상황을 그대로 검색해 보세요",
    text: "'환율', '평수', '더치페이', '자소서', '점심'처럼 지금 하려는 일을 적으면 필요한 도구만 바로 걸러집니다.",
  },
  {
    title: "두 도구를 이어 쓰면 편해요",
    text: "해외여행 경비는 환율 계산기로 원화를 확인한 뒤, 정산 도구로 1인당 금액과 카톡 문구까지 만들 수 있습니다.",
  },
  {
    title: "최근 쓴 도구는 홈에 남아요",
    text: "마지막으로 연 도구 3개가 이 브라우저에만 저장되어, 다음에 홈을 열면 바로 다시 들어갈 수 있습니다.",
  },
  {
    title: "휴대폰에 바로가기를 만들어 두세요",
    text: "브라우저 메뉴의 '홈 화면에 추가'를 쓰면 앱처럼 한 번에 열 수 있습니다. 설치는 필요 없습니다.",
  },
];

const FAQ = [
  {
    q: "회원가입이나 로그인이 필요한가요?",
    a: "아니요. 6가지 도구 모두 가입 없이 바로 쓸 수 있고, 모든 기능이 무료입니다.",
  },
  {
    q: "입력한 금액이나 글이 저장되거나 전송되나요?",
    a: "아니요. 계산은 브라우저 안에서만 이루어지고 서버로 보내지 않습니다. 브라우저에는 최근 사용한 도구, 이름 즐겨찾기, 환율 캐시, 이 기기의 이용 횟수만 남으며 설정에서 지울 수 있습니다.",
  },
  {
    q: "환율은 어디서 가져오고, 얼마나 자주 바뀌나요?",
    a: "키가 필요 없는 무료 공개 API에서 받아오고 6시간 동안 저장해 씁니다. 새로고침 버튼으로 직접 다시 받을 수 있으며, 인터넷이 없으면 마지막 환율이나 내장 기본값으로 계산하고 그 사실을 화면에 표시합니다.",
  },
  {
    q: "계산 결과를 그대로 믿어도 되나요?",
    a: "일상적인 감을 잡는 용도로는 충분하지만, 카드사 환율·수수료, 관세, 반올림 방식에 따라 실제 금액은 달라질 수 있습니다. 각 도구 아래 '계산 기준 및 주의사항'을 함께 확인해 주세요.",
  },
  {
    q: "광고가 표시되나요?",
    a: "운영 비용을 위해 결과 아래에만 광고가 표시될 수 있습니다. 입력칸이나 결과를 가리는 팝업·전면 광고는 없고, 광고가 설정되지 않은 동안에는 빈 광고 자리도 생기지 않습니다.",
  },
  {
    q: "스마트폰에서도 똑같이 쓸 수 있나요?",
    a: "네. 휴대폰 화면(360~430px)을 기준으로 만들었고, 태블릿·데스크톱에서는 더 넓게 펼쳐집니다. 같은 주소를 어느 기기에서 열어도 기능은 같습니다.",
  },
];

export default function HubPage() {
  usePageMeta({ title: SITE_TITLE, description: SITE_DESCRIPTION });
  const [query, setQuery] = useState("");
  const recent = useMemo(() => loadRecentTools(), []);
  const results = useMemo(() => filterTools(query), [query]);
  const searching = query.trim().length > 0;

  const renderCard = (tool: ToolMeta) => (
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
  );

  return (
    <div className="page hub">
      <header className="hub-header">
        <p className="hub-eyebrow">생활 유틸 6종</p>
        <h1 className="brand-name">퀵생활도구</h1>
        <p className="brand-sub">로그인·설치 없이, 3초면 끝</p>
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

      {searching ? (
        <section aria-label="생활 도구 6종" aria-live="polite">
          <div className="section-head">
            <h2>검색 결과 {results.length}개</h2>
          </div>

          {results.length === 0 ? (
            <div className="empty-state">
              <p className="empty-emoji" aria-hidden="true">
                🔎
              </p>
              <p>
                <strong>&lsquo;{query.trim()}&rsquo;</strong>에 맞는 도구가 없어요.
              </p>
              <p className="empty-hint">
                환율 · 평수 · 더치페이 · 글자수 · 랜덤 · 닉네임으로 검색해 보세요.
              </p>
              <button type="button" className="button ghost" onClick={() => setQuery("")}>
                전체 도구 보기
              </button>
            </div>
          ) : (
            <div className="tool-grid">{results.map(renderCard)}</div>
          )}
        </section>
      ) : (
        TOOL_GROUPS.map((group) => (
          <section key={group.id} className="tool-group" aria-labelledby={`group-${group.id}`}>
            <div className="section-head">
              <h2 id={`group-${group.id}`}>{group.title}</h2>
              <span className="section-note">{group.note}</span>
            </div>
            <div className="tool-grid">{group.tools.map((id) => renderCard(TOOL_MAP[id]))}</div>
          </section>
        ))
      )}

      {!searching ? (
        <section className="hub-block" aria-labelledby="hub-tips">
          <div className="section-head">
            <h2 id="hub-tips">이렇게 쓰면 더 빨라요</h2>
            <span className="section-note">{TOOLS.length}가지 도구 · 전부 무료</span>
          </div>
          <ul className="tip-list">
            {TIPS.map((tip, index) => (
              <li className="tip-item" key={tip.title}>
                <span className="tip-number" aria-hidden="true">
                  {index + 1}
                </span>
                <span>
                  <strong>{tip.title}</strong>
                  <span className="tip-text">{tip.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!searching ? (
        <section className="hub-block" aria-labelledby="hub-faq">
          <div className="section-head">
            <h2 id="hub-faq">자주 묻는 질문</h2>
          </div>
          <div className="faq-list">
            {FAQ.map((item) => (
              <details className="faq-item" key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
          <p className="hub-about-link">
            퀵생활도구가 어떤 사이트인지, 개인정보를 어떻게 다루는지는{" "}
            <Link to="/about">사이트 소개</Link>와 <Link to="/privacy">개인정보처리방침</Link>에서
            확인할 수 있어요.
          </p>
        </section>
      ) : null}

      <AdSlot placement="hub" />
    </div>
  );
}
