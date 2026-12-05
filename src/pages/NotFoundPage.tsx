import { Link } from "react-router-dom";
import { usePageMeta } from "../lib/seo";

export default function NotFoundPage() {
  usePageMeta({
    title: "페이지를 찾을 수 없어요 · 퀵생활도구",
    description: "주소가 바뀌었거나 없는 도구예요. 퀵생활도구 홈에서 6가지 생활 계산기를 바로 사용하세요.",
    noindex: true,
  });

  return (
    <div className="page tool-page">
      <div className="empty-state not-found">
        <p className="empty-emoji" aria-hidden="true">
          🧭
        </p>
        <h1>페이지를 찾을 수 없어요</h1>
        <p className="empty-hint">주소가 바뀌었거나 없는 도구예요.</p>
        <Link className="button primary" to="/">
          홈으로 가기
        </Link>
        <p className="empty-hint">
          찾는 도구가 있다면 <Link className="text-link" to="/about">사이트 소개</Link>에서 전체
          목록을 확인할 수 있어요.
        </p>
      </div>
    </div>
  );
}
