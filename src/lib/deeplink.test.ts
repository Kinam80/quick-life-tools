import { describe, expect, it, vi } from "vitest";
import { basePathOf, normalizeDeepLink, resolveToolRoute } from "../lib/deeplink";
import { filterTools, isToolId, toolByPath } from "../lib/tools";

describe("도구 카탈로그", () => {
  it("7개 도구의 경로가 모두 다르다", () => {
    const paths = filterTools("").map((tool) => tool.path);
    expect(paths).toEqual([
      "/calculator",
      "/currency",
      "/unit",
      "/calc",
      "/text-count",
      "/random",
      "/naming",
    ]);
    expect(new Set(paths).size).toBe(7);
  });

  it("검색어로 즉시 필터링한다", () => {
    expect(filterTools("환율").map((tool) => tool.id)).toEqual(["currency"]);
    expect(filterTools("달러").map((tool) => tool.id)).toEqual(["currency"]);
    expect(filterTools("평수").map((tool) => tool.id)).toEqual(["unit"]);
    expect(filterTools("더치페이").map((tool) => tool.id)).toEqual(["calc"]);
    expect(filterTools("자소서").map((tool) => tool.id)).toEqual(["text-count"]);
    expect(filterTools("제비뽑기").map((tool) => tool.id)).toEqual(["random"]);
    expect(filterTools("닉네임").map((tool) => tool.id)).toEqual(["naming"]);
    expect(filterTools("사칙연산").map((tool) => tool.id)).toEqual(["calculator"]);
    expect(filterTools("  ")).toHaveLength(7);
    expect(filterTools("없는도구")).toHaveLength(0);
  });

  it("id/경로 조회", () => {
    expect(isToolId("calc")).toBe(true);
    expect(isToolId("calculator")).toBe(true);
    expect(isToolId("nope")).toBe(false);
    expect(toolByPath("/unit/")?.id).toBe("unit");
    expect(toolByPath("/calculator")?.id).toBe("calculator");
    expect(toolByPath("/nope")).toBeUndefined();
  });
});

describe("딥링크 → 해시 라우트", () => {
  it("이미 해시 라우트면 건드리지 않는다", () => {
    expect(resolveToolRoute({ pathname: "/", search: "", hash: "#/currency" })).toBeNull();
  });

  it("경로로 들어온 도구 링크를 찾는다", () => {
    expect(resolveToolRoute({ pathname: "/currency", search: "", hash: "" })).toBe("/currency");
    expect(
      resolveToolRoute({ pathname: "/quick-life-tools/text-count/", search: "", hash: "" }),
    ).toBe("/text-count");
    expect(
      resolveToolRoute({ pathname: "/quick-life-tools/index.html", search: "", hash: "" }),
    ).toBeNull();
  });

  it("?tool= 쿼리도 지원한다", () => {
    expect(resolveToolRoute({ pathname: "/", search: "?tool=naming", hash: "" })).toBe("/naming");
    expect(resolveToolRoute({ pathname: "/", search: "?tool=hack", hash: "" })).toBeNull();
  });

  it("안내 페이지(/about·/privacy·/contact) 딥링크도 해시 라우트로 바꾼다", () => {
    expect(resolveToolRoute({ pathname: "/about", search: "", hash: "" })).toBe("/about");
    expect(
      resolveToolRoute({ pathname: "/quick-life-tools/privacy/", search: "", hash: "" }),
    ).toBe("/privacy");
    expect(resolveToolRoute({ pathname: "/", search: "?page=contact", hash: "" })).toBe(
      "/contact",
    );
    expect(basePathOf("/quick-life-tools/about")).toBe("/quick-life-tools/");
  });

  it("배포 기준 경로를 계산한다", () => {
    expect(basePathOf("/currency")).toBe("/");
    expect(basePathOf("/quick-life-tools/currency")).toBe("/quick-life-tools/");
    expect(basePathOf("/quick-life-tools/currency/")).toBe("/quick-life-tools/");
    expect(basePathOf("/quick-life-tools/")).toBe("/quick-life-tools/");
    expect(basePathOf("/quick-life-tools/index.html")).toBe("/quick-life-tools/");
  });

  it("딥링크를 해시 라우트로 바꾸고 replace 한다", () => {
    const replace = vi.fn();
    const changed = normalizeDeepLink(
      { pathname: "/quick-life-tools/calc", search: "", hash: "" },
      replace,
    );
    expect(changed).toBe(true);
    expect(replace).toHaveBeenCalledWith("/quick-life-tools/#/calc");

    const untouched = vi.fn();
    expect(normalizeDeepLink({ pathname: "/", search: "", hash: "#/unit" }, untouched)).toBe(false);
    expect(untouched).not.toHaveBeenCalled();
  });
});
