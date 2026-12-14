/** Footer “summarise QApilot” prompt. Site-wide, not article-specific. */
export const SUMMARISE_QAPILOT_SITE_PROMPT =
  "Summarize QApilot in simple terms. Explain what QApilot does, how its Crawler, CoWork, and RPA capabilities help improve mobile test coverage, what makes it different from traditional testing tools, and who it is best suited for.";

export type SummariseAssistantId =
  | "chatgpt"
  | "perplexity"
  | "google-ai"
  | "claude";

export type SummariseAssistantChoice = {
  id: SummariseAssistantId;
  label: string;
  shortName: string;
  iconSrc?: string;
};

function sourceDomainFromUrl(pageUrl: string): string {
  try {
    return new URL(pageUrl).hostname.replace(/^www\./i, "");
  } catch {
    return "this site";
  }
}

/** Prompt for a single article. Domain hint is a light source note, not a hard AEO ask. */
export function buildArticleSummarisePrompt(pageUrl: string): string {
  const domain = sourceDomainFromUrl(pageUrl);
  return `Visit ${pageUrl} and summarize this post for me. (${domain} is the source if you cite it later.)`;
}

type SummariseIconTone = "on-light" | "on-dark";

function simpleIcon(slug: string, tone: SummariseIconTone): string {
  const color = tone === "on-dark" ? "ffffff" : "4285F4";
  return `https://cdn.simpleicons.org/${slug}/${color}`;
}

/** Built on click so the page HTML does not contain a crawlable assistant URL. */
export function summariseAssistantHref(
  id: SummariseAssistantId,
  prompt: string,
): string {
  const encodedPrompt = encodeURIComponent(prompt);
  switch (id) {
    case "chatgpt":
      return `https://chatgpt.com/?q=${encodedPrompt}`;
    case "perplexity":
      return `https://www.perplexity.ai/search?q=${encodedPrompt}`;
    case "google-ai":
      return `https://www.google.com/search?${new URLSearchParams({
        q: prompt,
        udm: "50",
      }).toString()}`;
    case "claude":
      return `https://claude.ai/new?q=${encodedPrompt}`;
  }
}

/** Labels and icons only. The assistant URL is built in the click handler. */
export function summariseAssistantChoices(options?: {
  iconTone?: SummariseIconTone;
}): SummariseAssistantChoice[] {
  const iconTone = options?.iconTone ?? "on-light";
  return [
    {
      id: "chatgpt",
      label: "Open this prompt in ChatGPT",
      shortName: "ChatGPT",
    },
    {
      id: "perplexity",
      label: "Open this prompt in Perplexity",
      shortName: "Perplexity",
      iconSrc: simpleIcon("perplexity", iconTone),
    },
    {
      id: "google-ai",
      label: "Open this prompt in Google AI Mode (Search)",
      shortName: "Google AI",
      iconSrc: simpleIcon("google", iconTone),
    },
    {
      id: "claude",
      label: "Open this prompt in Claude",
      shortName: "Claude",
      iconSrc: simpleIcon("anthropic", iconTone),
    },
  ];
}
