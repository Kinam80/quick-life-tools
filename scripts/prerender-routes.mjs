#!/usr/bin/env node
/**
 * 빌드 후처리: 화면별 정적 HTML 과 sitemap.xml 을 만들어 둡니다.
 *
 * 왜 필요한가
 *   - 이 앱은 HashRouter 라 `/currency` 같은 주소는 원래 `#/currency` 로 리다이렉트됩니다.
 *   - GitHub Pages 는 없는 경로에 404.html 을 주지만, 그러면 딥링크가 **HTTP 404** 로 응답해
 *     검색엔진·미리보기 봇에게는 "없는 페이지"가 됩니다.
 *   - 그래서 dist/currency/index.html 처럼 화면마다 실제 파일을 만들어 두어 **HTTP 200** 으로
 *     응답하게 하고, 앱이 뜨는 순간 기존 딥링크 정규화(src/lib/deeplink.ts)가 해시 라우트로
 *     바꿔 줍니다. (404.html 은 알 수 없는 주소용으로 그대로 남습니다)
 *
 * canonical / og:url
 *   - 각 화면 HTML 의 canonical·og:url 을 자기 주소(예: https://tools.hancum.com/currency/)로 바꿉니다.
 *     GitHub Pages 는 디렉토리 주소를 `/currency/`(끝 슬래시)로 301 리다이렉트하므로 끝 슬래시를 붙입니다.
 *   - 사이트 주소는 커스텀 도메인 `https://tools.hancum.com` 입니다. (public/CNAME 과 같아야 함)
 *
 * 자산 경로
 *   - 기본 base `./` 빌드에서는 `./assets/...` 를 `../assets/...` 로 바꿔 한 단계 깊은 폴더에서도
 *     같은 파일을 찾게 합니다.
 *   - `VITE_BASE_PATH=/quick-life-tools/` 처럼 절대 경로로 빌드했다면 바꿀 것이 없습니다.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");

/** 사이트 주소(끝 슬래시 없이). public/CNAME 의 도메인과 같아야 합니다. */
const SITE_URL = "https://tools.hancum.com";

/** src/lib/tools.ts 의 도구 경로 + src/lib/site.ts 의 안내 페이지 경로와 같아야 합니다. */
const ROUTES = [
  "currency",
  "unit",
  "calc",
  "text-count",
  "random",
  "naming",
  "about",
  "privacy",
  "contact",
  "stats",
];

/** sitemap 에 넣을 화면 — 개인용 이용 통계(stats)는 검색 노출 대상이 아니라 제외합니다. */
const SITEMAP_ROUTES = ROUTES.filter((route) => route !== "stats");

const indexPath = join(DIST, "index.html");
if (!existsSync(indexPath)) {
  console.error("❌ dist/index.html 이 없습니다. 먼저 vite build 를 실행하세요.");
  process.exit(1);
}

const html = readFileSync(indexPath, "utf8");
const nested = html.replaceAll('"./assets/', '"../assets/').replaceAll("'./assets/", "'../assets/");

const CANONICAL = /(<link rel="canonical" href=")[^"]*(")/;
const OG_URL = /(<meta property="og:url" content=")[^"]*(")/;

/** 화면 하나의 HTML — canonical·og:url 을 그 화면 주소로 바꿉니다. */
function pageFor(route) {
  const url = `${SITE_URL}/${route}/`;
  return nested.replace(CANONICAL, `$1${url}$2`).replace(OG_URL, `$1${url}$2`);
}

let made = 0;
for (const route of ROUTES) {
  const dir = join(DIST, route);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), pageFor(route));
  made += 1;
}

// GitHub Pages 가 SPA fallback 으로 쓰는 404.html 은 루트에 그대로 둡니다.

const lastmod = new Date().toISOString().slice(0, 10);
const urls = [
  `  <url><loc>${SITE_URL}/</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>`,
  ...SITEMAP_ROUTES.map(
    (route) =>
      `  <url><loc>${SITE_URL}/${route}/</loc><lastmod>${lastmod}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>`,
  ),
];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`;
writeFileSync(join(DIST, "sitemap.xml"), sitemap);

console.log(`✓ 화면별 정적 HTML ${made}개 생성 (${ROUTES.join(", ")})`);
console.log(`✓ sitemap.xml ${urls.length}개 주소 생성 (${SITE_URL})`);
