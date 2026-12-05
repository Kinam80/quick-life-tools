import { useEffect, useMemo, useState } from "react";
import AdSlot from "../components/AdSlot";
import CopyButton from "../components/CopyButton";
import CrossToolLink from "../components/CrossToolLink";
import ResultCard from "../components/ResultCard";
import ToolGuide from "../components/ToolGuide";
import ToolHeader from "../components/ToolHeader";
import { pushRecentTool } from "../lib/storage";
import { usePageMeta } from "../lib/seo";
import { buildStatsText, countText, statRows } from "../lib/textCount";
import { TOOL_GUIDES } from "../lib/toolGuides";
import { TOOL_MAP } from "../lib/tools";

const TOOL = TOOL_MAP["text-count"];

export default function TextCountPage() {
  usePageMeta({ title: `${TOOL.title} · 퀵생활도구`, description: TOOL.description });
  const [text, setText] = useState("");

  useEffect(() => {
    pushRecentTool("text-count");
  }, []);

  const stats = useMemo(() => countText(text), [text]);
  const rows = useMemo(() => statRows(stats), [stats]);
  const summary = useMemo(() => buildStatsText(stats), [stats]);

  return (
    <div className="page tool-page">
      <ToolHeader icon={TOOL.icon} title={TOOL.shortTitle} />

      <section className="panel">
        <div className="text-area-head">
          <label htmlFor="text-input">글 붙여넣기</label>
          <button
            type="button"
            className="text-button"
            onClick={() => setText("")}
            disabled={text.length === 0}
          >
            전체 지우기
          </button>
        </div>
        <textarea
          id="text-input"
          className="text-area"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={"여기에 글을 붙여넣으면 바로 세어 드려요.\n자기소개서·이력서·과제 글자 제한 확인에 쓰세요."}
          rows={8}
          spellCheck={false}
        />
        <p className="field-help">
          입력한 글은 브라우저 밖으로 나가지 않아요. 한글은 UTF-8 3바이트, EUC-KR 2바이트로 계산합니다.
        </p>
      </section>

      <ResultCard
        title="세어 봤어요"
        testId="text-count-result"
        actions={<CopyButton text={summary} label="결과 복사" description="글자 수 결과 복사" />}
      >
        <p className="result-value result-value-md" data-testid="chars-without-spaces">
          {stats.charsWithoutSpaces.toLocaleString("ko-KR")}
          <span className="result-unit">자</span>
          <span className="result-aside">(공백 제외)</span>
        </p>
        <p className="result-sub">
          공백 포함 {stats.charsWithSpaces.toLocaleString("ko-KR")}자 · 단어 {stats.words.toLocaleString("ko-KR")}개
        </p>
        <dl className="stat-grid">
          {rows.map((row) => (
            <div key={row.label} className="stat-cell">
              <dt>
                {row.label}
                {row.hint ? <span className="stat-hint">{row.hint}</span> : null}
              </dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      </ResultCard>

      <AdSlot placement="text-count" />
      <CrossToolLink toolId={TOOL.next.id} label={TOOL.next.label} />
      <ToolGuide sections={TOOL_GUIDES["text-count"]} />
    </div>
  );
}
