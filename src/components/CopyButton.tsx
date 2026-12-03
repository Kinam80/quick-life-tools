import { useEffect, useRef, useState } from "react";
import { copyText } from "../lib/clipboard";

interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  /** 화면 낭독기용 설명 */
  description?: string;
}

export default function CopyButton({
  text,
  label = "복사",
  copiedLabel = "복사됨 ✓",
  className = "",
  description,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const handleCopy = async () => {
    const ok = await copyText(text);
    if (!ok) return;
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button
      type="button"
      className={`copy-button ${copied ? "is-copied" : ""} ${className}`.trim()}
      onClick={handleCopy}
      aria-label={description ?? `${label} 클립보드에 복사`}
      data-testid="copy-button"
    >
      {copied ? copiedLabel : label}
    </button>
  );
}
