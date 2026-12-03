import { Link } from "react-router-dom";
import { TOOL_MAP, type ToolId } from "../lib/tools";

interface CrossToolLinkProps {
  toolId: ToolId;
  label: string;
}

export default function CrossToolLink({ toolId, label }: CrossToolLinkProps) {
  const tool = TOOL_MAP[toolId];
  return (
    <Link className="cross-link" to={tool.path} data-testid="cross-tool-link">
      <span className="cross-link-icon" aria-hidden="true">
        {tool.icon}
      </span>
      <span className="cross-link-body">
        <span className="cross-link-eyebrow">다음 3초</span>
        <strong>{label}</strong>
      </span>
      <span className="cross-link-arrow" aria-hidden="true">
        →
      </span>
    </Link>
  );
}
