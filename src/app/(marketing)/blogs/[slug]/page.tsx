import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { tryCreateServerSupabaseClient } from "@/integrations/supabase/server";
import { ArticleHeroMedia } from "@/components/article/ArticleHeroMedia";
import "@/styles/article-content.css";
import { ArticleReadingLayout } from "@/components/article/ArticleReadingLayout";
import WriterCard from "@/components/WriterCard";
import { sanitizeRichText } from "@/lib/sanitizeRichText";
import RelatedPosts from "@/components/RelatedPosts";
import { ArrowLeft } from "lucide-react";
import { formatPublishedDate } from "@/lib/format-published";
import {
  estimateReadingTimeMinutes,
  formatReadingTimeLabel,
} from "@/lib/reading-time";
import { PATHS } from "@/lib/routes";
import { SITE_BASE_URL, DEFAULT_LOGO_URL } from "@/lib/constants";
import { buildBreadcrumbList } from "@/lib/breadcrumb";
import { articleMainEntityOfPage } from "@/lib/article-jsonld";
import { MarketingPageShell } from "@/components/marketing";
import { coverImageAltForTitle } from "@/components/CmsRemoteImage";
import { marketingHeroH1Class } from "@/lib/marketing-typography";
import { cn } from "@/lib/utils";
import { resolveSlugParam } from "@/lib/app-router-params";
import {
  absoluteUrlForOpenGraph,
  normalizeArticlePublishedTime,
} from "@/lib/share-metadata";
import {
  asString,
  asTrimmedString,
  commaSeparatedList,
  firstNonEmptyString,
} from "@/lib/cms-values";
import {
  logMetadataFallback,
  summarizeUnknownError,
} from "@/lib/server-telemetry";
import { BlogBookDemoCta, BlogCaseStudyCta } from "@/components/BlogInlineCtas";
import { splitBlogArticleForCtas } from "@/lib/blog-inline-ctas";
import { ArticleSummariseWithAI } from "@/components/summarise-with-ai/ArticleSummariseWithAI";
import { ArticleKeyTakeaways } from "@/components/ArticleKeyTakeaways";
import { CompareFaqSection } from "@/components/compare/CompareFaqSection";
import { formatPageTitle, formatPageTitleString } from "@/lib/page-title";
import {
  blogSlugRedirectTarget,
  canonicalBlogSlug,
  resolveBlogCmsSlug,
  RETIRED_BLOG_SLUGS,
} from "@/lib/content-slug-aliases";
import { faqsForBlogSlug } from "@/lib/page-faqs";
import {
  extractFaqItemsFromHtml,
  stripFaqSectionFromHtml,
} from "@/lib/extract-faq-from-html";
import { buildFaqPageJsonLd } from "@/lib/faq-jsonld";
import {
  buildOpenGraphImageMeta,
  defaultOpenGraphImage,
  formatMetaDescription,
} from "@/lib/seo";
import {
  crawlMetaDescription,
  crawlMetaTitle,
} from "@/lib/crawl-meta-overrides";
import { extractYouTubeId } from "@/utils/youtube";

/** Between narrow `max-w-6xl` + `section-full` and full-bleed: readable column + visible side margin. */
const ARTICLE_GUTTER =
  "w-full px-5 sm:px-6 md:px-8 lg:px-10 xl:px-12 2xl:px-14";
const ARTICLE_MAX_WIDTH = "mx-auto w-full max-w-7xl";

/** ISR: avoids `force-dynamic` + RSC streaming edge cases on some hosts; tune if CMS must be hotter. */
export const revalidate = 120;

/** Prebuild published posts so production can serve HTML from the prerender cache (fewer serverless RSC failures). */
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  const supabase = tryCreateServerSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("blogs")
    .select("slug")
    .eq("published", true);
  if (error || !data) return [];
  return data
    .map((row) => row.slug)
    .filter(
      (slug): slug is string =>
        typeof slug === "string" &&
        slug.length > 0 &&
        !(slug in RETIRED_BLOG_SLUGS),
    )
    .map((slug) => ({ slug: canonicalBlogSlug(slug) }));
}

/**
 * Returns minimal "Not found" metadata if the row is missing instead of calling
 * `notFound()` from inside `generateMetadata`. Throwing `NEXT_NOT_FOUND` from
 * metadata while a sibling `error.tsx` boundary exists has been observed to
 * escalate to Next's generic /500 page on Vercel rather than the proper /404
 * (related to vercel/next.js#65013). We let the page handler decide the HTTP
 * status. That path reliably renders a 404 via the segment-level
 * `not-found.tsx`.
 */
const NOT_FOUND_METADATA: Metadata = {
  title: "Article not found",
  description: "We couldn't find that QApilot blog post.",
  robots: { index: false, follow: false },
};

export async function generateMetadata({
  params,
}: {
  params: { slug: string } | Promise<{ slug: string }>;
}): Promise<Metadata> {
  const urlSlug = await resolveSlugParam(params);
  const cmsSlug = resolveBlogCmsSlug(urlSlug);
  const supabase = tryCreateServerSupabaseClient();
  if (!supabase) {
    logMetadataFallback({
      route: "/blogs/[slug]",
      contentType: "blogs",
      slug: urlSlug,
      reason: "supabase-unavailable",
    });
    return NOT_FOUND_METADATA;
  }
  const { data: blog, error } = await supabase
    .from("blogs")
    .select("*")
    .eq("slug", cmsSlug)
    .eq("published", true)
    .maybeSingle();

  if (error) {
    logMetadataFallback({
      route: "/blogs/[slug]",
      contentType: "blogs",
      slug: urlSlug,
      reason: "query-error",
      details: {
        message: error.message,
        code: error.code,
      },
    });
  }

  if (error || !blog) {
    return NOT_FOUND_METADATA;
  }

  const publicSlug = canonicalBlogSlug(blog.slug);
  const publicPath = `${PATHS.BLOGS}/${publicSlug}`;

  const baseTitle = firstNonEmptyString(blog.title) ?? "QApilot blog";
  const keyTakeaways = firstNonEmptyString(
    (blog as { description?: unknown }).description,
    blog.excerpt,
  );
  const description =
    crawlMetaDescription(cmsSlug, urlSlug) ??
    firstNonEmptyString(
      (blog as { seo_description?: unknown }).seo_description,
    ) ??
    keyTakeaways ??
    `Read ${baseTitle} on the QApilot blog. Expert insights on mobile app testing and QA automation.`;

  const metaTitle =
    crawlMetaTitle(cmsSlug, urlSlug) ??
    firstNonEmptyString(
      (blog as { seo_title?: unknown }).seo_title,
      blog.title,
    ) ??
    baseTitle;

  const ogRaw = firstNonEmptyString(
    (blog as { og_image_url?: unknown }).og_image_url,
    blog.featured_image,
  );
  const ogAbsolute = absoluteUrlForOpenGraph(ogRaw);
  const publishedTime = normalizeArticlePublishedTime(blog.published_date);

  const pageTitle = formatPageTitle(metaTitle);
  const displayTitle = formatPageTitleString(metaTitle);
  const ogImageAlt = coverImageAltForTitle(baseTitle);
  const ogImage =
    buildOpenGraphImageMeta(ogAbsolute, ogImageAlt) ?? defaultOpenGraphImage;
  const metaDescription = formatMetaDescription(description);

  try {
    return {
      title: pageTitle,
      description: metaDescription,
      alternates: {
        canonical: `${SITE_BASE_URL}${publicPath}`,
      },
      openGraph: {
        type: "article",
        title: displayTitle,
        description: metaDescription,
        url: `${SITE_BASE_URL}${publicPath}`,
        images: [ogImage],
        ...(publishedTime ? { publishedTime } : {}),
        authors: blog.author_name ? [blog.author_name] : undefined,
        siteName: "QApilot",
        locale: "en_US",
        tags: ["Mobile Testing", "QA Automation", "Test Automation"],
      },
      twitter: {
        card: "summary_large_image",
        title: displayTitle,
        description: metaDescription,
        images: [ogImage.url],
      },
    };
  } catch (error) {
    logMetadataFallback({
      route: "/blogs/[slug]",
      contentType: "blogs",
      slug: urlSlug,
      reason: "metadata-build-error",
      details: summarizeUnknownError(error),
    });
    return {
      title: pageTitle,
      description: metaDescription,
      alternates: {
        canonical: `${SITE_BASE_URL}${publicPath}`,
      },
    };
  }
}

const BLOG_CRAWL_LEADS: Record<
  string,
  { before: string; href?: string; label?: string; after?: string }
> = {
  "beyond-sequential-testing-accelerate-your-mobile-app-testing-with-parallel-execution":
    {
      before:
        "Parallel execution, measured: WIO runs 11,025 steps across 13 device models in one day, instead of a queue of one device at a time.",
    },
  "enhance-mobile-apps-end-to-end-lifecycle-with-ci-cd-integrations": {
    before:
      "The CI pattern in production: WIO's scheduler runs 20.3 hours per cycle, and 97% of that execution is outside working hours.",
  },
  "flutter-made-mobile-development-simple-qapilot-makes-testing-simple": {
    before:
      "WIO's Flutter banking app is the measured case: 89.3% step success on 11,025 nightly steps, Android 92.2% and iOS 91.3%.",
  },
  "from-manual-to-ai-driven-the-future-of-testing-unveiled": {
    before:
      "GrowSari moved from a regression plan to recorded automation: test steps grew 161% and active users 75% across the engagement checkpoints.",
  },
  "harnessing-visual-ai-to-achieve-flawless-ui-testing": {
    before:
      "A screenshot diff is one signal. On WIO, the release figure is 89.3% step success across 11,025 journey steps.",
  },
  "best-platforms-to-build-mobile-apps-in-2026": {
    before:
      "This is a 2026 landscape, not the product comparison. Book a demo to run one of your builds, or use the decision page:",
    href: PATHS.ALTERNATIVES_BROWSERSTACK,
    label: "BrowserStack alternatives",
    after: ".",
  },
  "browserstack-alternative-mobile-ai-testing": {
    before:
      "This article is the mobile-AI narrative. The comparison table lives on",
    href: PATHS.ALTERNATIVES_BROWSERSTACK,
    label: "BrowserStack alternatives",
    after: ". Book a demo to try the same flow on your app.",
  },
};

function ParallelTestingLink({ slug }: { slug: string }) {
  if (slug === "flaky-tests") {
    return (
      <p className="mt-8 text-base leading-relaxed text-foreground/90">
        See what causes{" "}
        <Link
          href={`${PATHS.BLOGS}/what-is-parallel-testing#what-makes-parallel-test-runs-flaky`}
          className="font-semibold text-primary hover:underline"
        >
          flaky parallel test runs
        </Link>
        .
      </p>
    );
  }
  if (slug === "self-healing-test-automation-mobile") {
    return (
      <p className="mt-8 text-base leading-relaxed text-foreground/90">
        See how{" "}
        <Link
          href={`${PATHS.BLOGS}/what-is-parallel-testing`}
          className="font-semibold text-primary hover:underline"
        >
          parallel runs
        </Link>{" "}
        stay stable.
      </p>
    );
  }
  return null;
}

function BlogCrawlLead({ slug }: { slug: string }) {
  const lead = BLOG_CRAWL_LEADS[slug];
  if (!lead) return null;
  return (
    <p className="mb-8 text-base leading-relaxed text-foreground md:text-lg">
      {lead.before}
      {lead.href && lead.label ? (
        <>
          {" "}
          <Link
            href={lead.href}
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            {lead.label}
          </Link>
        </>
      ) : null}
      {lead.after ?? null}
    </p>
  );
}

export default async function BlogPostPage({
  params,
}: {
  params: { slug: string } | Promise<{ slug: string }>;
}) {
  const supabase = tryCreateServerSupabaseClient();
  if (!supabase) {
    notFound();
  }

  const urlSlug = await resolveSlugParam(params);
  const redirectTo = blogSlugRedirectTarget(urlSlug);
  if (redirectTo) {
    permanentRedirect(`${PATHS.BLOGS}/${redirectTo}`);
  }
  const cmsSlug = resolveBlogCmsSlug(urlSlug);
  const { data: blog, error: blogError } = await supabase
    .from("blogs")
    .select("*")
    .eq("slug", cmsSlug)
    .eq("published", true)
    .maybeSingle();

  if (blogError || !blog) {
    notFound();
  }

  const publicSlug = canonicalBlogSlug(blog.slug);
  const publicPath = `${PATHS.BLOGS}/${publicSlug}`;

  let writer = null;
  if (blog.writer_id) {
    const { data } = await supabase
      .from("writers")
      .select("*")
      .eq("id", blog.writer_id)
      .maybeSingle();
    writer = data;
  }

  const { data: relatedPosts, error: relatedPostsError } = await supabase
    .from("blogs")
    .select(
      "id, title, slug, excerpt, featured_image, published_date, youtube_url",
    )
    .eq("published", true)
    .neq("id", blog.id)
    .order("published_date", { ascending: false })
    .limit(3);

  const safeRelatedPosts = relatedPostsError
    ? null
    : (relatedPosts ?? []).map((post) => ({
        ...post,
        slug: canonicalBlogSlug(post.slug),
      }));

  const breadcrumbData = buildBreadcrumbList([
    { name: "Home", path: PATHS.HOME },
    { name: "Blogs", path: PATHS.BLOGS },
    { name: blog.title, path: publicPath },
  ]);
  const articlePublishedTime = normalizeArticlePublishedTime(
    blog.published_date,
  );
  const articleModifiedTime =
    normalizeArticlePublishedTime(
      asTrimmedString((blog as { updated_at?: unknown }).updated_at),
    ) ?? articlePublishedTime;
  const articleImageUrl = absoluteUrlForOpenGraph(
    firstNonEmptyString(
      (blog as { og_image_url?: unknown }).og_image_url,
      blog.featured_image,
    ),
  );
  const articleUrl = `${SITE_BASE_URL}${publicPath}`;
  const descriptionText = firstNonEmptyString(
    (blog as { description?: unknown }).description,
    blog.excerpt,
  );
  const articleStructuredData: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: blog.title,
    url: articleUrl,
    ...articleMainEntityOfPage(articleUrl),
    ...(descriptionText ? { description: descriptionText } : {}),
    ...(articlePublishedTime ? { datePublished: articlePublishedTime } : {}),
    ...(articleModifiedTime ? { dateModified: articleModifiedTime } : {}),
    ...(articleImageUrl ? { image: articleImageUrl } : {}),
    publisher: {
      "@type": "Organization",
      name: "QApilot",
      logo: { "@type": "ImageObject", url: DEFAULT_LOGO_URL },
    },
    ...(blog.author_name
      ? { author: { "@type": "Person", name: blog.author_name } }
      : {}),
  };
  const blogJsonLdGraph: unknown[] = [articleStructuredData, breadcrumbData];

  const publishedLabel = formatPublishedDate(blog.published_date);
  const category = asTrimmedString((blog as { category?: unknown }).category);
  const tags = commaSeparatedList((blog as { tags?: unknown }).tags);
  const youtubeUrl = asTrimmedString(blog.youtube_url);
  const videoId = youtubeUrl ? extractYouTubeId(youtubeUrl) : null;
  if (videoId && articlePublishedTime) {
    articleStructuredData.video = {
      "@type": "VideoObject",
      name: blog.title,
      description: descriptionText || blog.title,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      uploadDate: articlePublishedTime,
      embedUrl: `https://www.youtube.com/embed/${videoId}`,
      contentUrl: `https://www.youtube.com/watch?v=${videoId}`,
      publisher: { "@type": "Organization", name: "QApilot" },
    };
  }
  const contentFormat =
    asTrimmedString(
      (blog as { content_format?: unknown }).content_format,
    ).toLowerCase() === "markdown"
      ? "markdown"
      : "html";
  const content = asString(blog.content);
  const readingTimeMinutes = estimateReadingTimeMinutes(content);
  const sanitizedContent = sanitizeRichText(content, contentFormat);
  const faqItems =
    extractFaqItemsFromHtml(sanitizedContent) ??
    faqsForBlogSlug(blog.slug) ??
    null;
  // Keep FAQs only in the accordion below the article, not inline in the body.
  const articleHtml = faqItems
    ? stripFaqSectionFromHtml(sanitizedContent)
    : sanitizedContent;
  if (faqItems) {
    blogJsonLdGraph.push(buildFaqPageJsonLd(faqItems));
  }
  const articleParts = splitBlogArticleForCtas(articleHtml);
  const blogJsonLd = {
    "@context": "https://schema.org",
    "@graph": blogJsonLdGraph,
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(blogJsonLd) }}
      />
      <MarketingPageShell background="soft">
        <main className="section-edge w-full py-16 md:py-20 lg:py-24">
          <div className={`${ARTICLE_GUTTER} ${ARTICLE_MAX_WIDTH}`}>
            <Link
              href="/blogs"
              className="inline-flex items-center gap-2 mb-8 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Blogs
            </Link>

            <ArticleReadingLayout
              media={
                <ArticleHeroMedia
                  youtubeUrl={youtubeUrl}
                  imageUrl={blog.featured_image}
                  imageAlt={`${blog.title} - QApilot Blog`}
                />
              }
              pageName={`Blog: ${blog.title}`}
              fieldIdPrefix={`blog-${publicSlug}`}
              header={
                <>
                  <h1 className={cn(marketingHeroH1Class, "mb-4 text-gradient")}>
                    {blog.title}
                  </h1>

                  {blog.slug === "browserstack-alternatives-2026" ? null : (
                    <div data-nosnippet="">
                      <ArticleSummariseWithAI
                        pageUrl={`${SITE_BASE_URL}${publicPath}`}
                      />
                    </div>
                  )}

                  {descriptionText ? (
                    <ArticleKeyTakeaways summary={descriptionText} />
                  ) : null}

                  {category || tags.length > 0 ? (
                    <div data-nosnippet="" className="mb-6 flex flex-wrap gap-2 text-sm">
                      {category ? (
                        <span className="rounded-md bg-primary/10 px-2.5 py-1 font-medium text-primary">
                          {category}
                        </span>
                      ) : null}
                      {tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-border bg-muted/50 px-2.5 py-1 text-muted-foreground"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <div data-nosnippet="" className="mb-8 flex items-center gap-4 border-b border-border pb-8">
                    <div>
                      {blog.author_name && (
                        <p className="font-semibold text-foreground">
                          {blog.author_name}
                        </p>
                      )}
                      {blog.author_designation && (
                        <p className="text-sm text-muted-foreground">
                          {blog.author_designation}
                        </p>
                      )}
                    </div>
                    <div className="ml-auto flex flex-col items-end gap-1 text-sm text-muted-foreground">
                      {readingTimeMinutes ? (
                        <span>{formatReadingTimeLabel(readingTimeMinutes)}</span>
                      ) : null}
                      {publishedLabel ? (
                        <time dateTime={blog.published_date ?? undefined}>
                          {publishedLabel}
                        </time>
                      ) : null}
                    </div>
                  </div>
                </>
              }
            >
            <div data-nosnippet="">
            <BlogCrawlLead slug={publicSlug} />

            {articleParts ? (
              <>
                <div
                  className="blog-content max-w-none"
                  dangerouslySetInnerHTML={{ __html: articleParts.intro }}
                />
                <BlogCaseStudyCta />
                <div
                  className="blog-content max-w-none"
                  dangerouslySetInnerHTML={{ __html: articleParts.middle }}
                />
                {articleParts.showDemoCta ? (
                  <>
                    <BlogBookDemoCta />
                    <div
                      className="blog-content max-w-none"
                      dangerouslySetInnerHTML={{ __html: articleParts.rest }}
                    />
                  </>
                ) : null}
              </>
            ) : (
              <div
                className="blog-content max-w-none"
                dangerouslySetInnerHTML={{
                  __html: articleHtml,
                }}
              />
            )}

            <ParallelTestingLink slug={publicSlug} />

            {writer &&
            typeof writer.name === "string" &&
            writer.name.trim().length > 0 ? (
              <WriterCard
                name={writer.name}
                designation={writer.designation}
                description={writer.description}
                linkedinUrl={writer.linkedin_url}
                profileImage={writer.profile_image}
              />
            ) : null}

            {faqItems ? (
              <div className="mt-12 md:mt-16">
                <CompareFaqSection
                  faqs={faqItems}
                  headingId="blog-faqs"
                  title={
                    <>
                      Frequently asked <span className="text-primary">questions</span>
                    </>
                  }
                />
              </div>
            ) : null}
            </div>
            </ArticleReadingLayout>

            <div data-nosnippet="">
              <RelatedPosts posts={safeRelatedPosts} basePath={PATHS.BLOGS} />
            </div>
          </div>
        </main>
      </MarketingPageShell>
    </>
  );
}
