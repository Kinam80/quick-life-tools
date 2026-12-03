/**
 * 광고 모듈.
 *
 * 정책
 * - 노출 위치는 메인 허브 하단과 각 도구 결과 카드 아래 두 곳뿐입니다.
 *   입력을 가리는 전면/팝업 광고는 없습니다.
 * - `mock`(기본): 실제 광고 요청 없이 자체 홍보 카드를 보여 줍니다.
 * - `adsense`: 스크립트 로드 실패(애드블록·네트워크 오류·타임아웃)면 슬롯을 통째로
 *   숨겨 빈 공간이 남지 않게 합니다.
 */

export type AdMode = "mock" | "adsense";

export interface AdConfig {
  mode: AdMode;
  clientId: string | null;
  slotId: string | null;
  /** adsense 설정이 불완전해 mock으로 내려온 경우 */
  fallbackFrom?: "adsense";
}

type EnvRecord = Record<string, string | undefined>;

function readImportMetaEnv(): EnvRecord {
  try {
    const meta = import.meta as unknown as { env?: EnvRecord };
    return meta.env ?? {};
  } catch {
    return {};
  }
}

export const AD_LOAD_TIMEOUT_MS = 6000;

export function resolveAdConfig(env: EnvRecord = readImportMetaEnv()): AdConfig {
  const requested = (env.VITE_AD_MODE ?? "").trim().toLowerCase();
  const clientId = (env.VITE_ADSENSE_CLIENT ?? "").trim() || null;
  const slotId = (env.VITE_ADSENSE_SLOT ?? "").trim() || null;

  if (requested !== "adsense") {
    return { mode: "mock", clientId, slotId };
  }
  if (!clientId) {
    return { mode: "mock", clientId: null, slotId, fallbackFrom: "adsense" };
  }
  return { mode: "adsense", clientId, slotId };
}

export function adConfig(): AdConfig {
  return resolveAdConfig();
}

export type AdState = "loading" | "ready" | "failed";

/** 로드에 실패했거나 애드블록이면 슬롯을 렌더링하지 않습니다. */
export function shouldRenderAd(state: AdState): boolean {
  return state === "ready";
}

/* ------------------------------------------------------------------ *
 * AdSense 스크립트 (브라우저 전용)
 * ------------------------------------------------------------------ */

const SCRIPT_FLAG = "data-qlt-adsense";
let adsenseLoad: { clientId: string; promise: Promise<boolean> } | null = null;

export function loadAdsenseScript(
  clientId: string | null,
  timeoutMs: number = AD_LOAD_TIMEOUT_MS,
): Promise<boolean> {
  if (typeof document === "undefined" || !clientId) return Promise.resolve(false);
  if (adsenseLoad && adsenseLoad.clientId === clientId) return adsenseLoad.promise;

  const existing = document.querySelector<HTMLScriptElement>(`script[${SCRIPT_FLAG}]`);
  if (existing?.dataset.loaded === "true") return Promise.resolve(true);

  const promise = new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
    script.setAttribute(SCRIPT_FLAG, "1");
    script.crossOrigin = "anonymous";

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      script.dataset.loaded = ok ? "true" : "false";
      resolve(ok);
    };

    script.onload = () => finish(true);
    script.onerror = () => finish(false);
    setTimeout(() => finish(false), Math.max(0, timeoutMs));
    document.head.appendChild(script);
  });

  adsenseLoad = { clientId, promise };
  return promise;
}

/** 슬롯 하나를 AdSense에 등록합니다. 스크립트가 없거나 차단되면 false. */
export function pushAdsenseSlot(): boolean {
  try {
    const w = window as unknown as { adsbygoogle?: unknown[] };
    if (!w.adsbygoogle) return false;
    w.adsbygoogle.push({});
    return true;
  } catch {
    return false;
  }
}

/** 테스트용 초기화 */
export function resetAdManagerForTest(): void {
  adsenseLoad = null;
}
