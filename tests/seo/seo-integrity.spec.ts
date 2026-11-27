import fs from 'node:fs';
import path from 'node:path';
import {
  buildArticleJsonLd,
  buildBreadcrumbJsonLd,
  buildCanonicalUrl,
  buildFaqJsonLd,
  buildOrganizationAndSoftwareJsonLd,
  VNSG_DISALLOWED_ROBOT_PATHS,
} from '@valuos/valuation-rules';

describe('VALUOS-VN SEO Integrity & Privacy Route Isolation Suite', () => {
  test('JSON-LD Organization, SoftwareApplication, Article E-E-A-T, FAQ & Breadcrumb hợp lệ', () => {
    const orgSoftware = buildOrganizationAndSoftwareJsonLd() as { '@graph': Array<Record<string, unknown>> };
    expect(orgSoftware['@graph']).toHaveLength(2);
    expect(orgSoftware['@graph'][0]['@type']).toBe('Organization');
    expect(orgSoftware['@graph'][1]['@type']).toBe('SoftwareApplication');

    const article = buildArticleJsonLd({
      url: 'https://valuos.vn/phap-ly-tham-dinh-gia/thong-tu-42-2024',
      headline: 'Hướng dẫn Thông tư 42/2024/TT-BTC',
      description: 'Quy chuẩn thẩm định giá bất động sản',
      datePublished: '2026-09-01T00:00:00+07:00',
      dateModified: '2026-11-20T00:00:00+07:00',
      authorName: 'Nguyễn Minh Tuấn',
      authorUrl: 'https://valuos.vn/chuyen-gia/nguyen-minh-tuan-tdv',
      authorLicenseNo: 'XIII18.1234',
      reviewerName: 'Lê Thu Hà',
    }) as Record<string, unknown>;

    expect(article['@type']).toBe('Article');
    expect((article.author as Record<string, unknown>).hasCredential).toBeDefined();

    const faq = buildFaqJsonLd([
      { question: 'Hiệu lực chứng thư tối đa bao lâu?', answer: 'Tối đa 06 tháng theo Luật Giá 16/2023.' },
    ]) as Record<string, unknown>;
    expect(faq['@type']).toBe('FAQPage');

    const bc = buildBreadcrumbJsonLd([
      { name: 'Trang chủ', url: 'https://valuos.vn' },
      { name: 'Pháp lý 2024' },
    ]) as Record<string, unknown>;
    expect(bc['@type']).toBe('BreadcrumbList');
  });

  test('Canonical URL loại bỏ tham số UTM và dấu gạch chéo thừa', () => {
    expect(buildCanonicalUrl('/phap-ly-tham-dinh-gia/tt42/?utm_source=fb#top')).toBe(
      'https://valuos.vn/phap-ly-tham-dinh-gia/tt42',
    );
    expect(buildCanonicalUrl('/')).toBe('https://valuos.vn');
  });

  test('robots.ts chặn tuyệt đối vùng nội bộ /app/, /portal/, /api/, /dashboard/, /cases/, /verify/', () => {
    const requiredDisallows = ['/app/', '/portal/', '/api/', '/dashboard/', '/cases/', '/verify/'];
    for (const prefix of requiredDisallows) {
      expect(VNSG_DISALLOWED_ROBOT_PATHS).toContain(prefix);
    }

    const repoRoot = path.resolve(__dirname, '../..');
    const robotsFile = fs.readFileSync(
      path.resolve(repoRoot, 'apps/web/src/app/robots.ts'),
      'utf8',
    );
    expect(robotsFile).toContain('VNSG_DISALLOWED_ROBOT_PATHS');
    expect(robotsFile).toContain('sitemap.xml');

    const verifyPageFile = fs.readFileSync(
      path.resolve(repoRoot, 'apps/web/src/app/(public)/verify/[code]/page.tsx'),
      'utf8',
    );
    expect(verifyPageFile).toContain('index: false');
    expect(verifyPageFile).toContain('follow: false');
  });
});
