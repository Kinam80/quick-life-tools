import type { GuideSection } from "../lib/toolGuides";

interface ToolGuideProps {
  sections: GuideSection[];
}

/** 도구 화면 하단의 안내 블록: 무엇인지 / 어떻게 쓰는지 / 기준과 주의사항 */
export default function ToolGuide({ sections }: ToolGuideProps) {
  return (
    <section className="guide" aria-labelledby="tool-guide-title" data-testid="tool-guide">
      <h2 className="guide-title" id="tool-guide-title">
        이 도구 자세히 보기
      </h2>
      {sections.map((section) => (
        <div className="guide-block" key={section.title}>
          <h3>{section.title}</h3>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      ))}
    </section>
  );
}
