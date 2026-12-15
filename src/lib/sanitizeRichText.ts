import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import { enhanceContentLinks } from "@/utils/seoLinkEnhancer";

marked.setOptions({ gfm: true, breaks: true });

function headingSlug(text: string): string {
  const plain = text
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, " and ")
    .replace(/&[a-z]+;/gi, " ")
    .toLowerCase();
  return plain
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

/** GitHub-style ids so in-article links can target an H2. */
function addHeadingIds(html: string): string {
  const seen = new Map<string, number>();
  return html.replace(
    /<(h[2-6])(\s[^>]*)?>([\s\S]*?)<\/\1>/gi,
    (full, tag: string, attrs: string | undefined, inner: string) => {
      if (attrs && /\sid\s*=/i.test(attrs)) return full;
      const base = headingSlug(inner);
      if (!base) return full;
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      const id = count === 0 ? base : `${base}-${count}`;
      return `<${tag}${attrs ?? ""} id="${id}">${inner}</${tag}>`;
    },
  );
}

export type RichTextFormat = "html" | "markdown";

/** Guard serverless OOM on pathological CMS payloads (still rare for normal posts). */
const MAX_SANITIZE_INPUT_CHARS = 900_000;
const SANITIZER_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: sanitizeHtml.defaults.allowedTags.concat([
    "img",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "table",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
    "pre",
    "code",
    "blockquote",
    "hr",
    "br",
    "span",
  ]),
  transformTags: {
    h1: "h2",
    img: (_tagName, attribs) => {
      const alt =
        typeof attribs.alt === "string" ? attribs.alt.trim() : "";
      if (alt) {
        return { tagName: "img", attribs };
      }
      const fromTitle =
        typeof attribs.title === "string" ? attribs.title.trim() : "";
      const fromSrc =
        typeof attribs.src === "string"
          ? attribs.src.split("/").pop()?.split("?")[0]?.replace(/[-_]/g, " ")
          : "";
      const fallback = fromTitle || fromSrc || "Article image";
      return {
        tagName: "img",
        attribs: { ...attribs, alt: fallback },
      };
    },
  },
  allowedAttributes: {
    ...sanitizeHtml.defaults.allowedAttributes,
    a: ["href", "name", "target", "rel", "title"],
    img: ["src", "srcset", "alt", "title", "width", "height", "loading"],
    "*": ["class", "id", "style"],
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  forbiddenTags: ["link", "meta", "base", "script", "iframe", "object", "embed"],
  allowedStyles: {
    "*": {
      color: [/^.*$/],
      "background-color": [/^.*$/],
      "text-align": [/^left$/, /^right$/, /^center$/, /^justify$/],
      "font-weight": [/^.*$/],
      "font-style": [/^.*$/],
      "text-decoration": [/^.*$/],
    },
  },
};

/**
 * CMS HTML / markdown → sanitized HTML for `dangerouslySetInnerHTML`.
 * Used from Server Components to avoid shipping huge strings through client `useMemo` RSC payloads.
 */
export function sanitizeRichText(
  html: string,
  contentFormat: RichTextFormat = "html",
): string {
  const source = html || "";
  if (source.length > MAX_SANITIZE_INPUT_CHARS) {
    return "<p>This article is too large to render in preview. Please open it in the CMS or shorten the body.</p>";
  }
  try {
    if (contentFormat === "markdown") {
      const raw = marked.parse(source, { async: false }) as string;
      return enhanceContentLinks(
        sanitizeHtml(addHeadingIds(raw), SANITIZER_OPTIONS),
      );
    }
    return enhanceContentLinks(
      sanitizeHtml(addHeadingIds(source), SANITIZER_OPTIONS),
    );
  } catch {
    return "";
  }
}
