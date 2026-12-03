import type { ReactNode } from "react";

interface ResultCardProps {
  title?: string;
  badge?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  tone?: "default" | "warn" | "ok";
  testId?: string;
}

export default function ResultCard({
  title = "결과",
  badge,
  children,
  actions,
  tone = "default",
  testId,
}: ResultCardProps) {
  return (
    <section className={`result-card tone-${tone}`} aria-live="polite" data-testid={testId}>
      <div className="result-head">
        <h2>{title}</h2>
        {badge}
      </div>
      <div className="result-body">{children}</div>
      {actions ? <div className="result-actions">{actions}</div> : null}
    </section>
  );
}
