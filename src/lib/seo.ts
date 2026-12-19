import { useEffect } from "react";

/** 라우트별 <title>·<meta description>·OG 태그를 갱신합니다. (SEO/공유 미리보기) */
export interface PageMeta {
  title: string;
  description: string;
  /** 404처럼 검색에 남기지 않을 화면 */
  noindex?: boolean;
}

export const SITE_NAME = "퀵생활도구";
export const SITE_TITLE =
  "3초 생활 계산기 — 환율·단위·더치페이·글자수 무료 즉시 계산 | 퀵생활도구";
export const SITE_DESCRIPTION =
  "로그인·설치 없이 3초 만에 끝내는 무료 생활 계산기. 간단 사칙연산 계산기, 환율·해외직구, 평수·인치 단위 변환, 더치페이 정산, 글자 수·바이트 세기, 랜덤 뽑기, 닉네임 작명을 한 화면에서 바로 계산하세요.";

export function toolPageMeta(toolTitle: string, description: string): PageMeta {
  return { title: `${toolTitle} · ${SITE_NAME}`, description };
}

function setMeta(selector: string, attribute: "name" | "property", key: string, content: string) {
  if (typeof document === "undefined") return;
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute("content", content);
}

export function applyPageMeta(meta: PageMeta): void {
  if (typeof document === "undefined") return;
  document.title = meta.title;
  setMeta('meta[name="description"]', "name", "description", meta.description);
  setMeta('meta[property="og:title"]', "property", "og:title", meta.title);
  setMeta('meta[property="og:description"]', "property", "og:description", meta.description);
  setMeta('meta[property="og:type"]', "property", "og:type", "website");
  setMeta('meta[property="og:site_name"]', "property", "og:site_name", SITE_NAME);
  setMeta('meta[property="og:locale"]', "property", "og:locale", "ko_KR");
  setMeta('meta[name="twitter:card"]', "name", "twitter:card", "summary_large_image");
  setMeta('meta[name="twitter:image"]', "name", "twitter:image", "https://tools.hancum.com/og-image.png");
  setMeta('meta[name="twitter:title"]', "name", "twitter:title", meta.title);
  setMeta('meta[name="twitter:description"]', "name", "twitter:description", meta.description);

  setMeta(
    'meta[name="robots"]',
    "name",
    "robots",
    meta.noindex ? "noindex, follow" : "index, follow",
  );
}

export function usePageMeta(meta: PageMeta): void {
  useEffect(() => {
    applyPageMeta(meta);
  }, [meta.title, meta.description, meta.noindex]);
}
