import { useEffect, useMemo, useState } from "react";
import AdSlot from "../components/AdSlot";
import CopyButton from "../components/CopyButton";
import CrossToolLink from "../components/CrossToolLink";
import ResultCard from "../components/ResultCard";
import SegmentedControl from "../components/SegmentedControl";
import ToolGuide from "../components/ToolGuide";
import ToolHeader from "../components/ToolHeader";
import {
  generateNames,
  LENGTHS,
  PURPOSES,
  VIBES,
  type NamingLength,
  type NamingPurpose,
  type NamingVibe,
} from "../lib/naming";
import {
  isFavorite,
  loadFavorites,
  pushRecentTool,
  toggleFavorite,
  type NamingFavorites,
} from "../lib/storage";
import { usePageMeta } from "../lib/seo";
import { TOOL_GUIDES } from "../lib/toolGuides";
import { TOOL_MAP } from "../lib/tools";

const TOOL = TOOL_MAP.naming;

export default function NamingPage() {
  usePageMeta({ title: `${TOOL.title} · 퀵생활도구`, description: TOOL.description });

  const [purpose, setPurpose] = useState<NamingPurpose>("game");
  const [vibe, setVibe] = useState<NamingVibe>("clean");
  const [length, setLength] = useState<NamingLength>("3");
  const [keyword, setKeyword] = useState("");
  const [seed, setSeed] = useState(0);
  const [favorites, setFavorites] = useState<NamingFavorites>(() => loadFavorites());
  const [justSaved, setJustSaved] = useState<string | null>(null);

  useEffect(() => {
    pushRecentTool("naming");
  }, []);

  const names = useMemo(
    () => generateNames({ purpose, vibe, length, keyword }, 10),
    [purpose, vibe, length, keyword, seed],
  );

  const savedNames = favorites[purpose] ?? [];

  const handleToggle = (name: string) => {
    const result = toggleFavorite(purpose, name);
    setFavorites(result.favorites);
    setJustSaved(result.saved ? name : null);
  };

  return (
    <div className="page tool-page">
      <ToolHeader icon={TOOL.icon} title={TOOL.shortTitle} />

      <section className="panel">
        <div className="field">
          <span className="field-label">어디에 쓸까요?</span>
          <SegmentedControl
            ariaLabel="이름 용도"
            value={purpose}
            onChange={(next) => {
              setPurpose(next);
              setJustSaved(null);
            }}
            columns={2}
            options={PURPOSES.map((item) => ({ value: item.id, label: item.label, icon: item.icon }))}
          />
        </div>

        <div className="field">
          <span className="field-label">분위기</span>
          <SegmentedControl
            ariaLabel="분위기"
            value={vibe}
            onChange={setVibe}
            columns={4}
            options={VIBES.map((item) => ({ value: item.id, label: item.label, icon: item.icon }))}
          />
        </div>

        <div className="field">
          <span className="field-label">글자 수</span>
          <SegmentedControl
            ariaLabel="글자 수"
            value={length}
            onChange={setLength}
            columns={3}
            options={LENGTHS.map((item) => ({ value: item.id, label: item.label }))}
          />
        </div>

        <div className="field">
          <label htmlFor="naming-keyword">꼭 넣고 싶은 단어 (선택)</label>
          <div className="field-control">
            <input
              id="naming-keyword"
              type="text"
              value={keyword}
              maxLength={8}
              placeholder="예: 달빛, 콩, K"
              autoComplete="off"
              onChange={(event) => setKeyword(event.target.value)}
            />
            {keyword ? (
              <button type="button" className="search-clear inline-clear" aria-label="키워드 지우기" onClick={() => setKeyword("")}>
                ✕
              </button>
            ) : null}
          </div>
          {keyword ? (
            <p className="field-help">키워드가 길면 글자 수 조건과 조금 달라질 수 있어요.</p>
          ) : null}
        </div>
      </section>

      <ResultCard
        title="추천 이름 10개"
        testId="naming-result"
        badge={<span className="badge badge-neutral">{names.length}개</span>}
        actions={
          <div className="result-action-row">
            <button type="button" className="button ghost" onClick={() => setSeed((value) => value + 1)}>
              다시 뽑기
            </button>
            <CopyButton text={names.join(", ")} label="전체 복사" description="추천 이름 전체 복사" />
          </div>
        }
      >
        <ul className="name-list" data-testid="name-list">
          {names.map((name) => {
            const saved = isFavorite(favorites, purpose, name);
            return (
              <li key={name} className="name-item">
                <span className="name-text">{name}</span>
                <span className="name-actions">
                  <button
                    type="button"
                    className={`heart ${saved ? "is-saved" : ""}`.trim()}
                    onClick={() => handleToggle(name)}
                    aria-label={saved ? `${name} 즐겨찾기 해제` : `${name} 즐겨찾기 추가`}
                    aria-pressed={saved}
                  >
                    {saved ? "♥" : "♡"}
                  </button>
                  <CopyButton text={name} label="복사" className="copy-small" description={`${name} 복사`} />
                </span>
              </li>
            );
          })}
        </ul>
        {justSaved ? <p className="result-note">♥ {justSaved} 즐겨찾기에 담았어요.</p> : null}
      </ResultCard>

      {savedNames.length > 0 ? (
        <section className="panel saved-panel" aria-label="즐겨찾기한 이름">
          <h2>즐겨찾기 · {PURPOSES.find((item) => item.id === purpose)?.label}</h2>
          <div className="saved-chips">
            {savedNames.map((name) => (
              <span key={name} className="saved-chip">
                {name}
                <button
                  type="button"
                  onClick={() => handleToggle(name)}
                  aria-label={`${name} 즐겨찾기에서 빼기`}
                >
                  ✕
                </button>
              </span>
            ))}
          </div>
        </section>
      ) : null}

      <AdSlot placement="naming" />
      <CrossToolLink toolId={TOOL.next.id} label={TOOL.next.label} />
      <ToolGuide sections={TOOL_GUIDES.naming} />
    </div>
  );
}
