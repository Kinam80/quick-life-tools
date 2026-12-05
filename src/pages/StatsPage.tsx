import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { gaStatus } from "../lib/analytics";
import { SITE_NAME, usePageMeta } from "../lib/seo";
import { SITE_URL } from "../lib/site";
import { toolByPath, TOOLS } from "../lib/tools";
import {
  clearStats,
  counterEnabled,
  emptyStats,
  loadStats,
  readVisitCount,
  topRoute,
  type LocalStats,
} from "../lib/visits";

const DESCRIPTION =
  "퀵생활도구 이용 통계. 실제 누적 방문 수와 이 브라우저에서의 이용 기록을 보여 주며, 숫자를 지어내지 않고 집계된 값만 표시합니다.";

const FIXED_LABELS: Record<string, string> = {
  "/": "홈(도구 모음)",
  "/about": "사이트 소개",
  "/privacy": "개인정보처리방침",
  "/contact": "문의 안내",
  "/stats": "이용 통계",
};

/** 라우트 경로를 사람이 읽는 이름으로 바꿉니다. (모르는 주소는 경로 그대로) */
export function routeLabel(route: string): string {
  const path = route.split("?")[0] ?? route;
  const fixed = FIXED_LABELS[path];
  if (fixed) return fixed;
  const tool = toolByPath(path);
  if (tool) return tool.shortTitle;
  return path;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" });
}

export default function StatsPage() {
  usePageMeta({ title: `이용 통계 · ${SITE_NAME}`, description: DESCRIPTION, noindex: true });

  const [stats, setStats] = useState<LocalStats>(() => loadStats());
  const [total, setTotal] = useState<number | null>(null);
  const [totalState, setTotalState] = useState<"loading" | "ok" | "error">(
    counterEnabled() ? "loading" : "error",
  );

  const refreshTotal = useCallback(async () => {
    if (!counterEnabled()) {
      setTotalState("error");
      return;
    }
    setTotalState("loading");
    const value = await readVisitCount();
    setTotal(value);
    setTotalState(value === null ? "error" : "ok");
  }, []);

  useEffect(() => {
    void refreshTotal();
  }, [refreshTotal]);

  const mostUsed = useMemo(() => topRoute(stats), [stats]);
  const routeRows = useMemo(
    () =>
      Object.entries(stats.routes)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8),
    [stats.routes],
  );

  const handleClear = () => {
    clearStats();
    setStats(emptyStats(new Date().toISOString()));
  };

  const ga = gaStatus();

  return (
    <div className="page info-page">
      <header className="info-header">
        <p className="info-eyebrow">이용 통계</p>
        <h1 className="info-title">이용 통계</h1>
        <p className="info-lead">
          사이트에 실제로 몇 명이 왔는지, 이 브라우저에서 어떤 도구를 썼는지 확인하는 화면입니다.
          집계되지 않은 숫자는 표시하지 않으며, 추정값이나 예시 숫자를 실제 값처럼 보여 주지
          않습니다.
        </p>
      </header>

      <section className="info-section" aria-labelledby="stats-total">
        <h2 id="stats-total">1. 사이트 누적 방문</h2>
        {totalState === "loading" ? (
          <p className="stat-value stat-value-muted" role="status">
            집계 서버에서 불러오는 중…
          </p>
        ) : totalState === "ok" && total !== null ? (
          <p className="stat-value" data-testid="visit-total">
            {total.toLocaleString("ko-KR")}
            <span className="stat-value-unit">명</span>
          </p>
        ) : (
          <p className="stat-value stat-value-muted" data-testid="visit-total-empty">
            지금은 집계 서버에 연결할 수 없습니다.
          </p>
        )}
        <ul className="info-list">
          <li>
            무료 공개 카운터(abacus.jasoncameron.dev)에 접속할 때마다 기록되는 값입니다. 브라우저
            세션마다 1회만 세므로, 같은 사람이 새로고침을 여러 번 해도 부풀지 않습니다.
          </li>
          <li>
            광고 차단기나 네트워크 문제로 집계 서버에 닿지 않으면 위 숫자 대신 안내가 표시됩니다.
            숫자를 임의로 만들어 채우지 않습니다.
          </li>
          <li>
            누구나 호출할 수 있는 공개 카운터라 외부에서 값을 올릴 수 있습니다. 정확한 분석은 아래
            3번 GA4를 사용하세요.
          </li>
        </ul>
        <p className="info-cta-row">
          <button type="button" className="button ghost" onClick={() => void refreshTotal()}>
            숫자 새로고침
          </button>
        </p>
      </section>

      <section className="info-section" aria-labelledby="stats-mine">
        <h2 id="stats-mine">2. 이 브라우저의 이용 기록</h2>
        <p>
          이 기기의 브라우저(localStorage)에만 저장된 기록입니다. 서버로 보내지 않으므로 운영자도
          볼 수 없고, 아래에서 바로 지울 수 있습니다.
        </p>
        <div className="stat-grid">
          <div className="stat-card">
            <span className="stat-card-label">이 브라우저에서 연 횟수</span>
            <strong className="stat-card-value" data-testid="stat-opens">
              {stats.opens.toLocaleString("ko-KR")}회
            </strong>
          </div>
          <div className="stat-card">
            <span className="stat-card-label">가장 많이 연 화면</span>
            <strong className="stat-card-value">
              {mostUsed ? `${routeLabel(mostUsed.route)} ${mostUsed.count}회` : "아직 없음"}
            </strong>
          </div>
          <div className="stat-card">
            <span className="stat-card-label">처음 방문</span>
            <strong className="stat-card-value stat-card-value-small">
              {stats.opens > 0 ? formatDateTime(stats.firstSeen) : "-"}
            </strong>
          </div>
          <div className="stat-card">
            <span className="stat-card-label">마지막 방문</span>
            <strong className="stat-card-value stat-card-value-small">
              {stats.opens > 0 ? formatDateTime(stats.lastSeen) : "-"}
            </strong>
          </div>
        </div>
        {routeRows.length > 0 ? (
          <table className="stat-table">
            <caption className="stat-table-caption">화면별로 연 횟수</caption>
            <thead>
              <tr>
                <th scope="col">화면</th>
                <th scope="col">횟수</th>
              </tr>
            </thead>
            <tbody>
              {routeRows.map(([route, count]) => (
                <tr key={route}>
                  <th scope="row">{routeLabel(route)}</th>
                  <td>{count.toLocaleString("ko-KR")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="info-small">아직 기록이 없습니다. 도구를 하나 열어 보세요.</p>
        )}
        <p className="info-cta-row">
          <button type="button" className="button ghost" onClick={handleClear}>
            이 기기 기록 지우기
          </button>
        </p>
      </section>

      <section className="info-section" aria-labelledby="stats-ga">
        <h2 id="stats-ga">3. 전체 방문자 분석 (GA4)</h2>
        {ga.configured ? (
          <>
            <p>
              Google Analytics 4가 연결되어 있습니다. 측정 ID <code>{ga.id}</code>로 방문자 수,
              유입 경로, 기기·국가, 도구별 조회가 집계됩니다. 보고서는 수집 후 몇 시간(최대 24시간)
              뒤에 나타납니다.
            </p>
            <p className="info-cta-row">
              <a
                className="button primary"
                href="https://analytics.google.com/"
                target="_blank"
                rel="noreferrer noopener"
              >
                GA4 보고서 열기
              </a>
            </p>
          </>
        ) : (
          <>
            <p>
              지금은 GA4 측정 ID가 설정되지 않아 상세 분석이 꺼져 있습니다. 코드는 이미 들어 있어서,
              아래 3단계만 하면 다음 배포부터 자동으로 켜집니다. (비용 0원, 카드 등록 없음)
            </p>
            <ol className="info-list info-list-numbered">
              <li>
                <a href="https://analytics.google.com/" target="_blank" rel="noreferrer noopener">
                  analytics.google.com
                </a>
                에서 속성을 만들고, 웹 스트림 주소에 <code>{SITE_URL}</code>를 넣습니다. 그러면{" "}
                <code>G-</code>로 시작하는 측정 ID가 나옵니다.
              </li>
              <li>
                프로젝트 폴더의 <code>.env.local</code>에{" "}
                <code>VITE_GA_MEASUREMENT_ID=G-XXXXXXXXXX</code>를 한 줄 추가합니다.
              </li>
              <li>
                <code>npm run deploy:gh-pages</code>로 다시 배포하면 끝입니다.
              </li>
            </ol>
            <p className="info-small">
              ID가 비어 있는 동안에는 gtag.js를 전혀 불러오지 않아 페이지도 느려지지 않습니다.
            </p>
          </>
        )}
      </section>

      <section className="info-section" aria-labelledby="stats-tools">
        <h2 id="stats-tools">4. 도구 바로 열기</h2>
        <ul className="info-tool-list">
          {TOOLS.map((tool) => (
            <li key={tool.id}>
              <Link to={tool.path}>
                <span className="info-tool-icon" aria-hidden="true">
                  {tool.icon}
                </span>
                <span className="info-tool-body">
                  <strong>{tool.shortTitle}</strong>
                  <span>{tool.tagline}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <p className="info-footnote">
        이 화면의 수치는 실제 집계 결과만 표시합니다. 방문자 개인을 식별하는 정보는 저장하지
        않으며, 자세한 내용은 <Link to="/privacy">개인정보처리방침</Link>에서 확인할 수 있습니다.
      </p>
    </div>
  );
}
