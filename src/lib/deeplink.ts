import { isInfoRoute } from "./site";
import { TOOLS, isToolId, toolByPath } from "./tools";

/**
 * 정적 호스팅 딥링크 처리.
 *
 * - canonical 주소는 `#/currency` 같은 해시 라우트입니다. (GitHub Pages 하위 경로에서도 안전)
 * - 그래도 `/currency`, `/about`, `?tool=currency` 로 들어온 링크를 그대로 열 수 있도록
 *   앱이 뜨는 순간 해시 라우트로 바꿔 줍니다. (Vercel/Netlify rewrite + 404.html 과 함께 동작)
 */

export interface LocationLike {
  pathname: string;
  search: string;
  hash: string;
}

/** 배포 경로를 뺀 마지막 주소 조각이 아는 화면인지 */
function knownRouteSegment(segment: string): string | null {
  if (isToolId(segment) || isInfoRoute(segment)) return `/${segment}`;
  return null;
}

/** 들어온 주소에서 도구/안내 라우트를 찾습니다. 이미 해시 라우트면 null. */
export function resolveToolRoute(location: LocationLike): string | null {
  if (location.hash.startsWith("#/")) return null;

  const params = new URLSearchParams(location.search);
  const queryTool = params.get("tool");
  if (queryTool && isToolId(queryTool)) {
    return `/${queryTool}`;
  }
  const queryPage = params.get("page");
  if (queryPage && isInfoRoute(queryPage)) {
    return `/${queryPage}`;
  }

  const path = location.pathname.replace(/\/index\.html$/i, "/").replace(/\/+$/, "");
  const last = path.split("/").filter(Boolean).pop() ?? "";
  const bySegment = knownRouteSegment(last);
  if (bySegment) return bySegment;

  const matched = toolByPath(path);
  if (matched) return matched.path;

  return null;
}

/** 알려진 화면 세그먼트를 떼어 낸 배포 기준 경로 (예: /quick-life-tools/) */
export function basePathOf(pathname: string): string {
  let path = pathname.replace(/\/index\.html$/i, "/");
  const segments = path.split("/").filter(Boolean);
  if (segments.length > 0 && knownRouteSegment(segments[segments.length - 1])) {
    segments.pop();
  }
  return `/${segments.join("/")}${segments.length > 0 ? "/" : ""}`;
}

/** 해시 라우트로 이동해야 하면 replace 하고 true 를 돌려줍니다. */
export function normalizeDeepLink(
  location: LocationLike,
  replace: (url: string) => void,
): boolean {
  const route = resolveToolRoute(location);
  if (!route) return false;
  const base = basePathOf(location.pathname);
  replace(`${base}#${route}`);
  return true;
}

/** 헤더의 로고/뒤로가기 링크용: 배포 경로를 유지한 채 허브로 */
export function hubHref(): string {
  if (typeof window === "undefined") return "/";
  return `${basePathOf(window.location.pathname)}#/`;
}

export const TOOL_ROUTES = TOOLS.map((tool) => tool.path);
export const INFO_PAGE_ROUTES = ["/about", "/privacy", "/contact", "/stats"];
