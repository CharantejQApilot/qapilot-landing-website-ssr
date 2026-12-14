"use client";

import type { ReactNode } from "react";
import {
  summariseAssistantHref,
  type SummariseAssistantId,
} from "@/lib/summarise-with-ai";

type SummariseAssistantButtonProps = {
  assistantId: SummariseAssistantId;
  prompt: string;
  label: string;
  className?: string;
  children: ReactNode;
};

/** Opens the assistant URL on click so the document has no crawlable href. */
export function SummariseAssistantButton({
  assistantId,
  prompt,
  label,
  className,
  children,
}: SummariseAssistantButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      className={className}
      onClick={() => {
        window.open(
          summariseAssistantHref(assistantId, prompt),
          "_blank",
          "noopener,noreferrer",
        );
      }}
    >
      {children}
    </button>
  );
}
