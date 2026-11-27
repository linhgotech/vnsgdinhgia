import { Injectable } from '@nestjs/common';
import { buildCanonicalUrl, VNSG_SITE_ORIGIN } from '@valuos/valuation-rules';
import { PrismaService } from '../common/prisma.service';

export interface SitemapEntryDto {
  url: string;
  lastModified: string;
  priority: number;
  silo: string;
}

const DEFAULT_CORE_SITEMAP: SitemapEntryDto[] = [
  { url: buildCanonicalUrl('/', VNSG_SITE_ORIGIN), lastModified: '2026-11-27T00:00:00Z', priority: 1.0, silo: 'CORE' },
  { url: buildCanonicalUrl('/phan-mem-tham-dinh-gia', VNSG_SITE_ORIGIN), lastModified: '2026-11-27T00:00:00Z', priority: 0.95, silo: 'SOLUTIONS' },
  { url: buildCanonicalUrl('/phap-ly-tham-dinh-gia', VNSG_SITE_ORIGIN), lastModified: '2026-11-27T00:00:00Z', priority: 0.9, silo: 'LEGAL' },
  { url: buildCanonicalUrl('/checklist-ho-so', VNSG_SITE_ORIGIN), lastModified: '2026-11-27T00:00:00Z', priority: 0.9, silo: 'CHECKLIST' },
  { url: buildCanonicalUrl('/verify', VNSG_SITE_ORIGIN), lastModified: '2026-11-27T00:00:00Z', priority: 0.85, silo: 'VERIFY' },
];

@Injectable()
export class SeoService {
  constructor(private readonly prisma: PrismaService) {}

  public async getDynamicSitemapEntries(): Promise<SitemapEntryDto[]> {
    try {
      const pages = await this.prisma.vnsgSeoPage.findMany({
        where: { status: 'PUBLISHED', isIndexable: true },
        select: {
          canonicalPath: true,
          updatedAt: true,
          sitemapPriority: true,
          silo: true,
        },
        orderBy: { sitemapPriority: 'desc' },
      });

      const dynamicEntries: SitemapEntryDto[] = pages.map((p) => ({
        url: buildCanonicalUrl(p.canonicalPath, VNSG_SITE_ORIGIN),
        lastModified: p.updatedAt.toISOString(),
        priority: Number(p.sitemapPriority),
        silo: p.silo,
      }));

      const seen = new Set(DEFAULT_CORE_SITEMAP.map((e) => e.url));
      return [
        ...DEFAULT_CORE_SITEMAP,
        ...dynamicEntries.filter((d) => !seen.has(d.url)),
      ];
    } catch {
      return DEFAULT_CORE_SITEMAP;
    }
  }

  public async getPageBySlug(slug: string) {
    return this.prisma.vnsgSeoPage.findFirst({
      where: { slug, status: 'PUBLISHED' },
    });
  }
}
