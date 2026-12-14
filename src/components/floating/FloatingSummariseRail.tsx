import {
  SUMMARISE_QAPILOT_SITE_PROMPT,
  summariseAssistantChoices,
} from "@/lib/summarise-with-ai";
import { cn } from "@/lib/utils";
import { OpenAIIcon } from "@/components/summarise-with-ai/OpenAIIcon";
import { SummariseAssistantButton } from "@/components/summarise-with-ai/SummariseAssistantButton";
import { floatingRailButtonClass, floatingRailShellLeftClass } from "@/components/floating/floating-rail-styles";

const assistants = summariseAssistantChoices({ iconTone: "on-dark" });

export function FloatingSummariseRail() {
  return (
    <nav
      aria-label="Summarise QApilot with AI"
      className={cn(floatingRailShellLeftClass, "top-40 hidden md:top-36 lg:flex")}
    >
      {assistants.map((assistant) => (
        <SummariseAssistantButton
          key={assistant.id}
          assistantId={assistant.id}
          prompt={SUMMARISE_QAPILOT_SITE_PROMPT}
          label={assistant.label}
          className={floatingRailButtonClass}
        >
          {assistant.id === "chatgpt" ? (
            <OpenAIIcon className="h-[18px] w-[18px] opacity-90 text-white" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- brand mark via Simple Icons CDN
            <img
              src={assistant.iconSrc}
              alt={`${assistant.shortName} logo`}
              width={18}
              height={18}
              className="h-[18px] w-[18px] shrink-0 opacity-90"
              loading="lazy"
              decoding="async"
            />
          )}
        </SummariseAssistantButton>
      ))}
    </nav>
  );
}
