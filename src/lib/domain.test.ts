import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SITE_URL } from "./site";

/**
 * 커스텀 도메인(tools.hancum.com)이 여러 파일에 흩어져 있어, 하나만 바뀌면
 * canonical·OG·sitemap 이 서로 다른 주소를 가리키게 됩니다. 그 드리프트를 막습니다.
 */
const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const DOMAIN = "tools.hancum.com";

describe("커스텀 도메인 설정", () => {
  it("public/CNAME 은 도메인 한 줄이다", () => {
    expect(read("public/CNAME").trim()).toBe(DOMAIN);
  });

  it("src/lib/site.ts 의 SITE_URL 이 CNAME 과 같다", () => {
    expect(SITE_URL).toBe(`https://${read("public/CNAME").trim()}/`);
  });

  it("index.html 의 canonical·og:url 이 사이트 주소를 가리킨다", () => {
    const html = read("index.html");
    expect(html).toContain(`<link rel="canonical" href="${SITE_URL}" />`);
    expect(html).toContain(`<meta property="og:url" content="${SITE_URL}" />`);
    expect(html).toContain(`<meta property="og:image" content="${SITE_URL}og-image.png" />`);
  });

  it("robots.txt 가 커스텀 도메인의 sitemap 을 알린다", () => {
    expect(read("public/robots.txt")).toContain(`Sitemap: ${SITE_URL}sitemap.xml`);
  });

  it("GitHub 저장소 주소는 커스텀 도메인으로 바꾸지 않는다", () => {
    const site = read("src/lib/site.ts");
    expect(site).toContain('"https://github.com/Kinam80/quick-life-tools"');
  });
});
