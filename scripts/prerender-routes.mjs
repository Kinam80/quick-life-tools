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
  "calculator",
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

/**
 * 화면별 정적 HTML 제목·설명 — 앱이 뜨기 전 검색엔진·미리보기 봇이 읽는 값입니다.
 * src/lib/tools.ts·src/pages/* 의 usePageMeta 문구와 맞춥니다.
 */
const ROUTE_META = {
  calculator: {
    title: "간단 계산기 — 사칙연산 · 퀵생활도구",
    description:
      "로그인 없이 바로 쓰는 기본 사칙연산 계산기. 더하기·빼기·곱하기·나누기, 소수점, 부호 바꾸기, 퍼센트를 숫자 키패드로 계산하세요.",
  },
  currency: {
    title: "환율·해외직구 감각 계산기 · 퀵생활도구",
    description:
      "미국 달러·일본 엔·유로·위안을 비롯한 18개 통화를 어떤 조합으로든 자유롭게 바꿔 계산하세요. 실시간 환율을 불러오고, 미국 $200·기타 국가 $150 관세 면세 한도도 함께 확인합니다.",
  },
  unit: {
    title: "생활 단위 변환기 · 퀵생활도구",
    description:
      "평↔㎡, 인치↔cm, 피트·마일↔m·km, 온스·파운드↔g·kg, 화씨↔섭씨를 입력하는 즉시 양방향 변환합니다. 10평·24평·55인치 같은 생활 프리셋과 원클릭 복사까지.",
  },
  calc: {
    title: "모임 정산·더치페이 & 퍼센트 계산기 · 퀵생활도구",
    description:
      "모임 총액과 인원을 넣으면 1인당 금액·나머지를 정리하고 카카오톡에 붙여넣을 정산 문구를 만들어 줍니다. 퍼센트 계산(값의 %·할인가·증감률)도 한 화면에.",
  },
  "text-count": {
    title: "글자 수·바이트 세기 · 퀵생활도구",
    description:
      "붙여넣은 글의 공백 포함·제외 글자 수, UTF-8/EUC-KR 바이트, 줄·문단 수를 동시에 보여 줍니다. 자소서·이력서 글자 제한 확인에 바로 사용하세요.",
  },
  random: {
    title: "랜덤 뽑기·순서 정하기 · 퀵생활도구",
    description:
      "메뉴·항목을 넣고 원하는 인원만큼 뽑으세요. 룰렛처럼 돌아가는 애니메이션, 이전 당첨자 제외 재뽑기, 참가자 전원 순서 섞기까지 무료로.",
  },
  naming: {
    title: "이름·닉네임·팀명 조합기 · 퀵생활도구",
    description:
      "게임 닉네임·모임/팀명·브랜드/채널명·캐릭터 이름을 분위기와 글자 수에 맞춰 10개씩 추천합니다. 마음에 드는 후보는 즐겨찾기하고 원클릭 복사하세요.",
  },
  about: {
    title: "사이트 소개 · 퀵생활도구",
    description:
      "퀵생활도구는 로그인·설치 없이 쓰는 무료 생활 계산 도구 7종입니다. 무엇을 하는 사이트인지, 어떤 원칙으로 만들고 운영하는지 안내합니다.",
  },
  privacy: {
    title: "개인정보처리방침 · 퀵생활도구",
    description:
      "퀵생활도구 개인정보처리방침. 회원가입 없이 브라우저에서만 계산하며, 브라우저에 저장되는 항목과 외부 서비스 이용, 이용자의 선택 방법을 안내합니다.",
  },
  contact: {
    title: "문의 안내 · 퀵생활도구",
    description:
      "퀵생활도구 문의 안내. 오류 신고, 계산 결과 문의, 광고·제휴 문의를 보낼 수 있는 실제 창구와 함께 적어 주시면 좋은 정보를 안내합니다.",
  },
  stats: {
    title: "이용 통계 · 퀵생활도구",
    description: "퀵생활도구 이용 통계 — 방문자 수와 인기 도구를 확인합니다.",
  },
};

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function replaceMeta(html, selector, attr, key, value) {
  const escaped = escapeHtml(value);
  const re = new RegExp(`<meta\\s+${attr}="${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s+content="[^"]*"\\s*/?>`);
  if (!re.test(html)) return html;
  return html.replace(re, `<meta ${attr}="${key}" content="${escaped}" />`);
}

const indexPath = join(DIST, "index.html");
if (!existsSync(indexPath)) {
  console.error("❌ dist/index.html 이 없습니다. 먼저 vite build 를 실행하세요.");
  process.exit(1);
}

const html = readFileSync(indexPath, "utf8");
const nested = html
  .replaceAll('"./assets/', '"../assets/')
  .replaceAll("'./assets/", "'../assets/")
  // 매니페스트는 도메인 루트 고정 주소 — 하위 화면(/calculator/ 등)에서도 같은 파일을 가리키게 합니다.
  .replaceAll('href="./manifest.json"', 'href="/manifest.json"');

const CANONICAL = /(<link rel="canonical" href=")[^"]*(")/;
const OG_URL = /(<meta property="og:url" content=")[^"]*(")/;

/** 화면 하나의 HTML — canonical·og:url 과 화면별 제목·설명을 그 화면에 맞춥니다. */
function pageFor(route) {
  const url = `${SITE_URL}/${route}/`;
  let html = nested.replace(CANONICAL, `$1${url}$2`).replace(OG_URL, `$1${url}$2`);
  const meta = ROUTE_META[route];
  if (!meta) return html;
  const title = escapeHtml(meta.title);
  const description = escapeHtml(meta.description);
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
  html = replaceMeta(html, "meta", "name", "description", description);
  html = replaceMeta(html, "meta", "property", "og:title", title);
  html = replaceMeta(html, "meta", "property", "og:description", description);
  html = replaceMeta(html, "meta", "name", "twitter:title", title);
  html = replaceMeta(html, "meta", "name", "twitter:description", description);
  if (route === "stats") {
    html = replaceMeta(html, "meta", "name", "robots", "noindex, follow");
  }
  return html;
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
