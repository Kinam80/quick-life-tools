import { describe, expect, it } from "vitest";
import cname from "../../public/CNAME?raw";
import robotsTxt from "../../public/robots.txt?raw";
import indexHtml from "../../index.html?raw";
import { SITE_URL } from "./site";

/**
 * 커스텀 도메인(tools.hancum.com)이 여러 파일에 흩어져 있어, 하나만 바뀌면
 * canonical·OG·sitemap 이 서로 다른 주소를 가리키게 됩니다. 그 드리프트를 막습니다.
 */
const DOMAIN = "tools.hancum.com";

describe("커스텀 도메인 설정", () => {
  it("public/CNAME 은 도메인 한 줄이다", () => {
    expect(cname.trim()).toBe(DOMAIN);
  });

  it("src/lib/site.ts 의 SITE_URL 이 CNAME 과 같다", () => {
    expect(SITE_URL).toBe(`https://${cname.trim()}/`);
  });

  it("index.html 의 canonical·og:url 이 사이트 주소를 가리킨다", () => {
    expect(indexHtml).toContain(`<link rel="canonical" href="${SITE_URL}" />`);
    expect(indexHtml).toContain(`<meta property="og:url" content="${SITE_URL}" />`);
    expect(indexHtml).toContain(`<meta property="og:image" content="${SITE_URL}og-image.png" />`);
  });

  it("robots.txt 가 커스텀 도메인의 sitemap 을 알린다", () => {
    expect(robotsTxt).toContain(`Sitemap: ${SITE_URL}sitemap.xml`);
  });

  it("GitHub 저장소 주소는 커스텀 도메인으로 바꾸지 않는다", () => {
    expect(SITE_URL).not.toContain("github.com");
  });
});
