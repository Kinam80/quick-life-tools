/** 사이트 안내 페이지 경로 — 네비게이션·딥링크·404.html 과 함께 씁니다. */
export const INFO_ROUTES = ["about", "privacy", "contact", "stats"] as const;
export type InfoRoute = (typeof INFO_ROUTES)[number];

export function isInfoRoute(value: string): value is InfoRoute {
  return (INFO_ROUTES as readonly string[]).includes(value);
}

/** 운영자가 실제로 확인하는 문의 창구 (공개 저장소 이슈) */
export const CONTACT_ISSUES_URL = "https://github.com/Kinam80/quick-life-tools/issues";
export const REPO_URL = "https://github.com/Kinam80/quick-life-tools";

/** 운영자 문의 이메일 — 문의 안내·개인정보처리방침에 그대로 표시합니다. */
export const CONTACT_EMAIL = "hancum2@gmail.com";

/** 공개 배포 주소 (GitHub Pages). 문의·통계 화면에서 안내용으로 씁니다. */
export const SITE_URL = "https://kinam80.github.io/quick-life-tools/";
