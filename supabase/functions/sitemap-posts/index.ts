import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

/** Marketing site origin; set `SITE_BASE_URL` secret for staging/preview. */
function siteBaseUrl(): string {
  const raw = Deno.env.get('SITE_BASE_URL')?.trim() ?? 'https://qapilot.io'
  try {
    return new URL(raw).origin
  } catch {
    return 'https://qapilot.io'
  }
}

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    // Create Supabase client with service role key for full access
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // Fetch all published blog posts with featured images and youtube URLs
    const { data: blogs, error } = await supabaseClient
      .from('blogs')
      .select('slug, updated_at, published_date, title, excerpt, featured_image, youtube_url')
      .eq('published', true)
      .order('published_date', { ascending: false })

    if (error) {
      console.error('Error fetching blogs:', error)
      throw error
    }

    // Helper to extract YouTube video ID
    const extractYouTubeId = (url: string): string | null => {
      const match = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/)
      return match ? match[1] : null
    }

    const base = siteBaseUrl()

    // CMS rows keep the long slug. The site 308s those to a short canonical.
    // Keep in sync with src/lib/content-slug-aliases.ts.
    const BLOG_CMS_TO_SHORT: Record<string, string> = {
      'leveraging-image-recognition-for-robust-and-self-healing-test-automation-with-qapilot':
        'image-recognition-self-healing-tests',
    }
    const RETIRED_BLOG_SLUGS = new Set([
      'best-browserstack-alternatives-2026',
      'mobile-testing-tools',
      'automated-qa-testing-software-mobile',
      'parallel-mobile-app-testing',
      'beyond-sequential-testing-accelerate-your-mobile-app-testing-with-parallel-execution',
    ])

    // Generate XML sitemap with image and video extensions
    const urlEntries = blogs?.flatMap(blog => {
      if (RETIRED_BLOG_SLUGS.has(blog.slug)) return []
      const slug = BLOG_CMS_TO_SHORT[blog.slug] ?? blog.slug
      let imageTag = ''
      if (blog.featured_image) {
        imageTag = `
    <image:image>
      <image:loc>${escapeXml(blog.featured_image)}</image:loc>
      <image:title>${escapeXml(blog.title)}</image:title>
    </image:image>`
      }

      let videoTag = ''
      if (blog.youtube_url) {
        const videoId = extractYouTubeId(blog.youtube_url)
        if (videoId) {
          const videoDescription =
            (typeof blog.excerpt === 'string' && blog.excerpt.trim()) || blog.title
          const published = blog.published_date
            ? new Date(blog.published_date).toISOString()
            : ''
          const publicationTag = published
            ? `
      <video:publication_date>${escapeXml(published)}</video:publication_date>`
            : ''
          videoTag = `
    <video:video>
      <video:thumbnail_loc>https://i.ytimg.com/vi/${videoId}/hqdefault.jpg</video:thumbnail_loc>
      <video:title>${escapeXml(blog.title)}</video:title>
      <video:description>${escapeXml(videoDescription)}</video:description>
      <video:player_loc>https://www.youtube.com/embed/${videoId}</video:player_loc>${publicationTag}
    </video:video>`
        }
      }

      return [`  <url>
    <loc>${base}/blogs/${slug}</loc>
    <lastmod>${new Date(blog.updated_at).toISOString().split('T')[0]}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.6</priority>${imageTag}${videoTag}
  </url>`]
    }).join('\n') || ''

    const xmlContent = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"
        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${urlEntries}
</urlset>`

    // Return XML with proper content-type
    return new Response(xmlContent, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=30',
      },
    })
  } catch (error) {
    console.error('Error generating sitemap:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }
})

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}
