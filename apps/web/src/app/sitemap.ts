import type { MetadataRoute } from 'next';
import { buildCanonicalUrl, VNSG_SITE_ORIGIN } from '@valuos/valuation-rules';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: buildCanonicalUrl('/', VNSG_SITE_ORIGIN),
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: buildCanonicalUrl('/verify', VNSG_SITE_ORIGIN),
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.85,
    },
  ];

  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!apiUrl) {
    return staticEntries;
  }

  try {
    const res = await fetch(`${apiUrl.replace(/\/+$/, '')}/public/seo/sitemap`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return staticEntries;
    const envelope = (await res.json()) as {
      success: boolean;
      data?: Array<{ url: string; lastModified: string; priority: number }>;
    };
    if (!envelope.success || !Array.isArray(envelope.data)) {
      return staticEntries;
    }
    return envelope.data.map((entry) => ({
      url: entry.url,
      lastModified: new Date(entry.lastModified),
      changeFrequency: 'weekly' as const,
      priority: entry.priority,
    }));
  } catch {
    return staticEntries;
  }
}
