import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { adConfig, loadAdsenseScript, pushAdsenseSlot, shouldRenderAd, type AdConfig, type AdState } from "../lib/adManager";
import { TOOL_MAP, type ToolId } from "../lib/tools";

export interface AdSlotProps {
  /** "hub" 또는 도구 id — 목업 카드에서 추천할 도구를 고릅니다. */
  placement: ToolId | "hub";
  config?: AdConfig;
  /** 테스트/지연 로딩 주입용 */
  loader?: (clientId: string | null) => Promise<boolean>;
}

const MOCK_COPY: Record<ToolId | "hub", { title: string; text: string; target: ToolId }> = {
  hub: { title: "메뉴 고민 끝", text: "점심 메뉴, 랜덤으로 3초 만에 정하기", target: "random" },
  calculator: { title: "나눠 내야 한다면", text: "더치페이 정산 문구까지 한 번에", target: "calc" },
  currency: { title: "이거 나눠야 한다면", text: "더치페이 정산 문구까지 한 번에", target: "calc" },
  unit: { title: "해외직구 전에", text: "관세 면세 한도까지 같이 확인하기", target: "currency" },
  calc: { title: "무엇을 먹을지 고민될 때", text: "메뉴 뽑기로 바로 정하기", target: "random" },
  "text-count": { title: "닉네임도 필요하다면", text: "10개 후보를 바로 뽑아 보기", target: "naming" },
  random: { title: "팀 이름까지 정했다면", text: "모임·팀명 후보 10개 뽑기", target: "naming" },
  naming: { title: "글자 수 제한 확인", text: "공백 포함·제외, 바이트까지 세기", target: "text-count" },
};

export default function AdSlot({ placement, config = adConfig(), loader = loadAdsenseScript }: AdSlotProps) {
  const [state, setState] = useState<AdState | null>(null);
  const pushed = useRef(false);
  const isAdsense = config.mode === "adsense" && Boolean(config.clientId);

  useEffect(() => {
    if (!isAdsense) return;
    let alive = true;
    loader(config.clientId)
      .then((ok) => {
        if (alive) setState(ok ? "ready" : "failed");
      })
      .catch(() => {
        if (alive) setState("failed");
      });
    return () => {
      alive = false;
    };
  }, [isAdsense, config.clientId, loader]);

  useEffect(() => {
    if (state !== "ready" || pushed.current) return;
    pushed.current = true;
    const ok = pushAdsenseSlot();
    if (!ok) setState("failed");
  }, [state]);

  // 승인 전·미설정(off): 광고 영역을 아예 그리지 않습니다. (빈 박스 없음)
  if (config.mode === "off") return null;

  if (isAdsense) {
    if (state === null || !shouldRenderAd(state)) return null; // 로딩·실패·차단 시 자리도 남기지 않습니다.
    return (
      <aside className="ad-slot" data-testid="ad-slot" aria-label="광고">
        <span className="ad-label">광고</span>
        <ins
          className="adsbygoogle ad-ins"
          data-ad-client={config.clientId ?? undefined}
          data-ad-slot={config.slotId ?? undefined}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </aside>
    );
  }

  const copy = MOCK_COPY[placement];
  const target = TOOL_MAP[copy.target];
  return (
    <aside className="ad-slot ad-mock" data-testid="ad-slot" aria-label="함께 보면 좋은 도구">
      <span className="ad-label">함께 보기</span>
      <Link className="ad-mock-card" to={target.path}>
        <span className="ad-mock-icon" aria-hidden="true">
          {target.icon}
        </span>
        <span className="ad-mock-body">
          <strong>{copy.title}</strong>
          <span>{copy.text}</span>
        </span>
        <span className="ad-mock-arrow" aria-hidden="true">
          →
        </span>
      </Link>
    </aside>
  );
}
