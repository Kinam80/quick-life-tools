import { useEffect, useMemo, useRef, useState } from "react";
import AdSlot from "../components/AdSlot";
import CopyButton from "../components/CopyButton";
import CrossToolLink from "../components/CrossToolLink";
import ResultCard from "../components/ResultCard";
import SegmentedControl from "../components/SegmentedControl";
import ToolGuide from "../components/ToolGuide";
import ToolHeader from "../components/ToolHeader";
import { pushRecentTool } from "../lib/storage";
import { usePageMeta } from "../lib/seo";
import { TOOL_GUIDES } from "../lib/toolGuides";
import {
  parseItems,
  pickWinners,
  previewSample,
  rankParticipants,
  remainingCandidates,
  type RankedParticipant,
} from "../lib/random";
import { TOOL_MAP } from "../lib/tools";

const TOOL = TOOL_MAP.random;
const DEFAULT_MENU = ["김치찌개", "된장찌개", "제육볶음", "짜장면", "마라탕", "샐러드"];
const DEFAULT_PARTICIPANTS = ["기남", "지수", "민준", "서연", "도윤"];
const SPIN_MS = 900;

type Mode = "pick" | "order";

export default function RandomPage() {
  usePageMeta({ title: `${TOOL.title} · 퀵생활도구`, description: TOOL.description });

  const [mode, setMode] = useState<Mode>("pick");
  const [itemsInput, setItemsInput] = useState(DEFAULT_MENU.join("\n"));
  const [participantsInput, setParticipantsInput] = useState(DEFAULT_PARTICIPANTS.join("\n"));
  const [winnerCount, setWinnerCount] = useState(1);
  const [excludePrevious, setExcludePrevious] = useState(false);
  const [winners, setWinners] = useState<string[]>([]);
  const [previousWinners, setPreviousWinners] = useState<string[]>([]);
  const [spinning, setSpinning] = useState(false);
  const [preview, setPreview] = useState<string[]>([]);
  const [orderResult, setOrderResult] = useState<RankedParticipant[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const timers = useRef<{
    interval: ReturnType<typeof setInterval> | null;
    timeout: ReturnType<typeof setTimeout> | null;
  }>({ interval: null, timeout: null });

  useEffect(() => {
    pushRecentTool("random");
    return () => {
      if (timers.current.interval) clearInterval(timers.current.interval);
      if (timers.current.timeout) clearTimeout(timers.current.timeout);
    };
  }, []);

  const activeInput = mode === "pick" ? itemsInput : participantsInput;
  const items = useMemo(() => parseItems(activeInput), [activeInput]);

  const resetResults = () => {
    setWinners([]);
    setPreviousWinners([]);
    setOrderResult([]);
    setPreview([]);
    setNotice(null);
  };

  const available = excludePrevious ? remainingCandidates(items, previousWinners) : items;

  const handleDraw = () => {
    if (items.length === 0 || spinning) return;
    setNotice(null);

    if (mode === "order") {
      setOrderResult(rankParticipants(items));
      return;
    }

    if (excludePrevious && available.length === 0) {
      setNotice("모든 후보를 이미 뽑았어요. '이전 당첨자 제외'를 끄면 처음부터 다시 뽑을 수 있어요.");
      return;
    }

    const desired = Math.min(winnerCount, available.length);
    if (desired < winnerCount) {
      setNotice(`후보가 ${available.length}개뿐이라 ${desired}명만 뽑았어요.`);
    }
    const picked = pickWinners(items, desired, {
      exclude: excludePrevious ? previousWinners : [],
    });

    setSpinning(true);
    setWinners([]);
    setPreview(previewSample(available, desired));

    if (timers.current.interval) clearInterval(timers.current.interval);
    if (timers.current.timeout) clearTimeout(timers.current.timeout);

    timers.current.interval = setInterval(() => {
      setPreview(previewSample(available, desired));
    }, 90);
    timers.current.timeout = setTimeout(() => {
      if (timers.current.interval) clearInterval(timers.current.interval);
      timers.current.interval = null;
      timers.current.timeout = null;
      setPreview([]);
      setWinners(picked);
      setPreviousWinners(picked);
      setSpinning(false);
    }, SPIN_MS);
  };

  const copyText =
    mode === "pick"
      ? winners.length > 0
        ? `🎲 뽑기 결과: ${winners.join(", ")}`
        : ""
      : orderResult.length > 0
        ? `📋 순서: ${orderResult.map((item) => `${item.order}. ${item.name}`).join(" / ")}`
        : "";

  return (
    <div className="page tool-page">
      <ToolHeader icon={TOOL.icon} title={TOOL.shortTitle} />

      <SegmentedControl
        ariaLabel="뽑기 방식"
        value={mode}
        onChange={(next) => {
          setMode(next);
          resetResults();
        }}
        options={[
          { value: "pick", label: "항목 뽑기", icon: "🎯" },
          { value: "order", label: "순서 정하기", icon: "🔢" },
        ]}
      />

      <section className="panel">
        <div className="text-area-head">
          <label htmlFor="random-items">{mode === "pick" ? "뽑을 항목" : "참가자"}</label>
          <span className="text-area-count">{items.length}개</span>
        </div>
        <textarea
          id="random-items"
          className="text-area"
          value={activeInput}
          onChange={(event) => {
            if (mode === "pick") {
              setItemsInput(event.target.value);
            } else {
              setParticipantsInput(event.target.value);
            }
            resetResults();
          }}
          placeholder={"줄바꿈 또는 쉼표로 구분해 주세요.\n예: 김치찌개, 된장찌개, 짜장면"}
          rows={6}
          spellCheck={false}
        />

        {items.length === 0 ? (
          <p className="field-error" role="alert">
            {mode === "pick" ? "뽑을 항목" : "참가자"}을 1개 이상 입력해 주세요. 줄바꿈이나 쉼표로
            구분할 수 있어요.
          </p>
        ) : null}

        {mode === "pick" ? (
          <>
            <div className="field">
              <span className="field-label">뽑을 인원</span>
              <div className="stepper" role="group" aria-label="뽑을 인원 선택">
                <button
                  type="button"
                  className="stepper-button"
                  onClick={() => setWinnerCount((value) => Math.max(1, value - 1))}
                  disabled={winnerCount <= 1}
                  aria-label="뽑을 인원 줄이기"
                >
                  −
                </button>
                <output className="stepper-value" data-testid="winner-count">
                  {winnerCount}명
                </output>
                <button
                  type="button"
                  className="stepper-button"
                  onClick={() => setWinnerCount((value) => Math.min(5, value + 1))}
                  disabled={winnerCount >= 5}
                  aria-label="뽑을 인원 늘리기"
                >
                  +
                </button>
              </div>
            </div>

            <label className="toggle-row">
              <span>
                <strong>이전 당첨자 제외</strong>
                <span className="toggle-hint">
                  {excludePrevious
                    ? `남은 후보 ${available.length}개`
                    : "켜면 이미 뽑힌 항목은 다시 나오지 않아요"}
                </span>
              </span>
              <input
                type="checkbox"
                checked={excludePrevious}
                onChange={(event) => {
                  setExcludePrevious(event.target.checked);
                  if (!event.target.checked) setPreviousWinners([]);
                }}
                aria-label="이전 당첨자 제외"
              />
            </label>
          </>
        ) : (
          <p className="field-help">참가자 전원의 순서를 무작위로 섞어 1번부터 알려 드려요.</p>
        )}

        <button
          type="button"
          className="button primary big"
          onClick={handleDraw}
          disabled={items.length === 0 || spinning}
          data-testid="draw-button"
        >
          {spinning ? "뽑는 중…" : mode === "pick" ? `${winnerCount}명 뽑기` : "순서 섞기"}
        </button>
        {notice ? <p className="notice">{notice}</p> : null}
      </section>

      <ResultCard
        title={mode === "pick" ? "당첨" : "정해진 순서"}
        testId="random-result"
        badge={
          mode === "pick" && winners.length > 0 ? (
            <span className="badge badge-neutral">{winners.length}명</span>
          ) : undefined
        }
        actions={<CopyButton text={copyText} label="결과 복사" description="뽑기 결과 복사" />}
      >
        {mode === "pick" ? (
          spinning ? (
            <div className="rolling" aria-live="polite" data-testid="rolling">
              {preview.map((name, index) => (
                <span key={`${name}-${index}`} className="winner-chip is-rolling">
                  {name}
                </span>
              ))}
            </div>
          ) : winners.length > 0 ? (
            <>
              <div className="winners" data-testid="winners">
                {winners.map((name) => (
                  <span key={name} className="winner-chip">
                    <span aria-hidden="true">🎉</span> {name}
                  </span>
                ))}
              </div>
              <p className="result-note">마음에 안 들면 다시 뽑아도 됩니다. 결과는 공정하게 무작위예요.</p>
            </>
          ) : (
            <p className="result-hint">항목을 넣고 뽑기 버튼을 누르면 여기에 당첨이 나와요.</p>
          )
        ) : orderResult.length > 0 ? (
          <ol className="order-list" data-testid="order-list">
            {orderResult.map((item) => (
              <li key={item.name}>
                <span className="order-number">{item.order}</span>
                <span className="order-name">{item.name}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="result-hint">참가자를 넣고 순서 섞기를 누르면 1번부터 정해 드려요.</p>
        )}
      </ResultCard>

      <AdSlot placement="random" />
      <CrossToolLink toolId={TOOL.next.id} label={TOOL.next.label} />
      <ToolGuide sections={TOOL_GUIDES.random} />
    </div>
  );
}
