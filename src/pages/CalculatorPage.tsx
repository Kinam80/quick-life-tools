import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import AdSlot from "../components/AdSlot";
import CrossToolLink from "../components/CrossToolLink";
import ToolGuide from "../components/ToolGuide";
import ToolHeader from "../components/ToolHeader";
import {
  createInitialCalcState,
  expressionText,
  pressCalcKey,
  type CalcState,
} from "../lib/calculator";
import { handleExtraLoadFailure, markExtraLoaded } from "../lib/extraLoadGuard";
import { usePageMeta } from "../lib/seo";
import { pushRecentTool } from "../lib/storage";
import { TOOL_GUIDES } from "../lib/toolGuides";
import { TOOL_MAP } from "../lib/tools";

const TOOL = TOOL_MAP.calculator;

type ExtraPanel = ComponentType<{ onClose: () => void }>;

interface KeyDef {
  key: string;
  label: string;
  aria: string;
  kind?: "fn" | "op" | "eq";
}

const KEYPAD: KeyDef[] = [
  { key: "C", label: "C", aria: "모두 지우기", kind: "fn" },
  { key: "⌫", label: "⌫", aria: "한 글자 지우기", kind: "fn" },
  { key: "%", label: "%", aria: "퍼센트", kind: "fn" },
  { key: "÷", label: "÷", aria: "나누기", kind: "op" },
  { key: "7", label: "7", aria: "7" },
  { key: "8", label: "8", aria: "8" },
  { key: "9", label: "9", aria: "9" },
  { key: "×", label: "×", aria: "곱하기", kind: "op" },
  { key: "4", label: "4", aria: "4" },
  { key: "5", label: "5", aria: "5" },
  { key: "6", label: "6", aria: "6" },
  { key: "−", label: "−", aria: "빼기", kind: "op" },
  { key: "1", label: "1", aria: "1" },
  { key: "2", label: "2", aria: "2" },
  { key: "3", label: "3", aria: "3" },
  { key: "+", label: "+", aria: "더하기", kind: "op" },
  { key: "±", label: "±", aria: "부호 바꾸기", kind: "fn" },
  { key: "0", label: "0", aria: "0" },
  { key: ".", label: ".", aria: "소수점" },
  { key: "=", label: "=", aria: "계산하기", kind: "eq" },
];

function normalizeKeyDef(def: KeyDef): KeyDef {
  // 엔진의 빼기 기호는 "-" — 화면 표시만 "−"
  return def.key === "−" ? { ...def, key: "-" } : def;
}

export default function CalculatorPage() {
  usePageMeta({ title: `${TOOL.title} · 퀵생활도구`, description: TOOL.description });

  const [state, setState] = useState<CalcState>(() => createInitialCalcState());
  const [extraPanel, setExtraPanel] = useState<ExtraPanel | null>(null);
  const [extraOpen, setExtraOpen] = useState(false);
  const [extraLoadError, setExtraLoadError] = useState(false);
  const loadingExtraRef = useRef(false);

  useEffect(() => {
    pushRecentTool("calculator");
  }, []);

  /**
   * 숨겨진 입구가 열릴 때만 화면 코드를 **필요할 때 불러옵니다(동적 import)**.
   * 첫 화면 번들(index.html·메인 JS)에는 이 화면에 대한 어떤 단서도 들어가지 않습니다.
   *
   * 배포 직후 예전 탭이 열어 둔 상태에서 청크 파일 이름이 바뀌면 이 import 가 404 로
   * 실패합니다. 조용히 삼키지 않고 한 번만 자동 새로고침하고(무한 루프 방지),
   * 그 뒤에도 실패하면 "새 버전이 반영돼 새로고침이 필요해요" 안내와 버튼을 보여 줍니다.
   */
  const openExtraPanel = useCallback(() => {
    if (extraPanel) {
      setExtraOpen(true);
      return;
    }
    if (loadingExtraRef.current) return;
    loadingExtraRef.current = true;
    setExtraLoadError(false);
    void import("../calc-extra/Overlay")
      .then((mod) => {
        markExtraLoaded();
        setExtraPanel(() => mod.default);
        setExtraOpen(true);
      })
      .catch(() => {
        loadingExtraRef.current = false;
        if (handleExtraLoadFailure() === "notice") setExtraLoadError(true);
      });
  }, [extraPanel]);

  /** [계산기로 숨기기]·ESC·탭 전환 — 표시를 0 으로 되돌리고 덮개 화면을 내립니다. */
  const hideExtraPanel = useCallback(() => {
    setExtraOpen(false);
    setState(createInitialCalcState());
  }, []);

  const handleKey = useCallback(
    (key: string) => {
      if (extraOpen) return;
      const next = pressCalcKey(state, key);
      setState({ ...next, activated: false });
      if (next.activated) {
        // 표시값이 3000 인 채로 '+' 를 연속 3번 — 동적 import 로 덮개 화면을 엽니다.
        openExtraPanel();
      }
    },
    [extraOpen, state, openExtraPanel],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (extraOpen) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      let key: string | null = null;
      if (/^[0-9]$/.test(event.key)) key = event.key;
      else if (event.key === "." || event.key === "+" || event.key === "-") key = event.key;
      else if (event.key === "*") key = "×";
      else if (event.key === "/") key = "÷";
      else if (event.key === "Enter" || event.key === "=") key = "=";
      else if (event.key === "Backspace") key = "⌫";
      else if (event.key === "Escape" || event.key.toLowerCase() === "c") key = "C";
      else if (event.key === "%") key = "%";
      if (!key) return;
      event.preventDefault();
      handleKey(key);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [extraOpen, handleKey]);

  const expression = expressionText(state);

  return (
    <div className="page tool-page calculator-page">
      <ToolHeader icon={TOOL.icon} title={TOOL.shortTitle} />

      <section className="panel calc-panel" aria-label="계산기">
        <div className="calc-display">
          <div className="calc-expression" aria-hidden="true">
            {expression || "\u00a0"}
          </div>
          <div className="calc-value" data-testid="calc-display" aria-live="polite">
            {state.display}
          </div>
          {state.error ? (
            <p className="calc-error" role="alert">
              {state.error}
            </p>
          ) : null}
        </div>

        <div className="calc-keypad" role="group" aria-label="계산기 버튼">
          {KEYPAD.map((raw) => {
            const def = normalizeKeyDef(raw);
            const className = `calc-key${def.kind ? ` calc-key-${def.kind}` : ""}`;
            return (
              <button
                key={def.label}
                type="button"
                className={className}
                aria-label={def.aria}
                onClick={() => handleKey(def.key)}
              >
                {def.label}
              </button>
            );
          })}
        </div>
        <p className="calc-hint">키보드 숫자·연산자로도 계산할 수 있어요. C 로 처음부터 다시.</p>
      </section>

      {extraLoadError ? (
        <div className="calc-update-notice" role="alert" data-testid="calc-update-notice">
          <span>새 버전이 반영돼 새로고침이 필요해요.</span>
          <button
            type="button"
            className="calc-update-reload"
            onClick={() => window.location.reload()}
            data-testid="calc-update-reload"
          >
            새로고침
          </button>
        </div>
      ) : null}

      <AdSlot placement="calculator" />
      <CrossToolLink toolId={TOOL.next.id} label={TOOL.next.label} />
      <ToolGuide sections={TOOL_GUIDES.calculator} />

      {extraOpen && extraPanel
        ? (() => {
            const Panel = extraPanel;
            return <Panel onClose={hideExtraPanel} />;
          })()
        : null}
    </div>
  );
}
