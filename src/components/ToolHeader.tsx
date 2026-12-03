import { Link } from "react-router-dom";

interface ToolHeaderProps {
  icon?: string;
  title: string;
}

export default function ToolHeader({ icon, title }: ToolHeaderProps) {
  return (
    <header className="tool-header">
      <Link className="back-button" to="/" aria-label="도구 목록으로 돌아가기">
        <span aria-hidden="true">←</span>
      </Link>
      <h1 className="tool-header-title">
        {icon ? (
          <span className="tool-header-icon" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        {title}
      </h1>
    </header>
  );
}
