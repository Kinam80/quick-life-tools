import { useEffect } from "react";

/** 라우트별 <title>·<meta description> 를 갱신합니다. (SEO/공유 미리보기) */
export interface PageMeta {
  title: string;
  description: string;
}

export const SITE_NAME = "퀵생활도구";
export const SITE_TITLE = "퀵생활도구 · 3초 생활 계산기 6종";
export const SITE_DESCRIPTION =
  "로그인·설치 없이 3초 만에 끝내는 생활 유틸 6종. 환율·해외직구, 평수·인치·온스 단위 변환, 더치페이 정산, 글자 수·바이트, 랜덤 뽑기, 닉네임 작명을 한 화면에서 바로 계산하세요.";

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
}

export function usePageMeta(meta: PageMeta): void {
  useEffect(() => {
    applyPageMeta(meta);
  }, [meta.title, meta.description]);
}
