export interface SeoBreadcrumbItem {
  name: string;
  url?: string;
}

export interface SeoFaqItem {
  question: string;
  answer: string;
}

export interface SeoArticleInput {
  url: string;
  headline: string;
  description: string;
  datePublished: string;
  dateModified: string;
  authorName: string;
  authorUrl: string;
  authorLicenseNo?: string;
  reviewerName?: string;
}

export const VNSG_SITE_ORIGIN = 'https://valuos.vn';

export const VNSG_DISALLOWED_ROBOT_PATHS: readonly string[] = [
  '/app/',
  '/portal/',
  '/admin/',
  '/auth/',
  '/api/',
  '/dashboard/',
  '/cases/',
  '/survey/',
  '/verify/',
] as const;

export function buildOrganizationAndSoftwareJsonLd(siteOrigin: string = VNSG_SITE_ORIGIN): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${siteOrigin}/#organization`,
        name: 'VALUOS-VN',
        alternateName: 'Valuation Automation & Legal Unified Operating System Vietnam',
        url: siteOrigin,
        logo: {
          '@type': 'ImageObject',
          url: `${siteOrigin}/logo.png`,
          width: 512,
          height: 512,
        },
        areaServed: { '@type': 'Country', name: 'Vietnam' },
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'sales',
          email: 'enterprise@valuos.vn',
          availableLanguage: ['Vietnamese', 'English'],
        },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${siteOrigin}/#software`,
        name: 'VALUOS-VN — Hệ điều hành Thẩm định giá Chuẩn Pháp lý',
        applicationCategory: 'BusinessApplication',
        applicationSubCategory: 'Valuation Compliance & Automation SaaS',
        operatingSystem: 'Web, iOS PWA, Android PWA',
        inLanguage: 'vi-VN',
        publisher: { '@id': `${siteOrigin}/#organization` },
        featureList: [
          'Tuân thủ Luật Giá 16/2023/QH15, NĐ 78/2024/NĐ-CP và Hệ Thông tư 30-42/2024/TT-BTC',
          'Dynamic Checklist & AI OCR cho 5 nhóm tài sản',
          'Khảo sát hiện trường PWA Offline-first gắn GPS & Watermark chống giả mạo',
          'Bản đồ PostGIS CompDB & Calculation Engine chuẩn số học Decimal',
          'Kiểm soát 3 tầng QA, Ký số HSM/USB Token & Mã QR Ed25519 xác thực công khai',
          'Lưu trữ bất biến WORM 10 năm & Lõi bảo mật VNSG-Shield Core',
        ],
        offers: {
          '@type': 'AggregateOffer',
          priceCurrency: 'VND',
          lowPrice: '0',
          highPrice: '18000000',
          offerCount: '4',
        },
      },
    ],
  };
}

export function buildArticleJsonLd(
  input: SeoArticleInput,
  siteOrigin: string = VNSG_SITE_ORIGIN,
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: input.headline,
    description: input.description,
    inLanguage: 'vi-VN',
    datePublished: input.datePublished,
    dateModified: input.dateModified,
    mainEntityOfPage: input.url,
    publisher: { '@id': `${siteOrigin}/#organization` },
    author: {
      '@type': 'Person',
      name: input.authorName,
      url: input.authorUrl,
      jobTitle: 'Thẩm định viên về giá Hành nghề',
      ...(input.authorLicenseNo
        ? {
            hasCredential: {
              '@type': 'EducationalOccupationalCredential',
              credentialCategory: `Thẻ Thẩm định viên về giá số ${input.authorLicenseNo}`,
              recognizedBy: {
                '@type': 'GovernmentOrganization',
                name: 'Bộ Tài chính Việt Nam',
              },
            },
          }
        : {}),
    },
    ...(input.reviewerName
      ? {
          reviewedBy: {
            '@type': 'Person',
            name: input.reviewerName,
            jobTitle: 'Trưởng phòng Kiểm soát Chất lượng Thẩm định giá',
          },
        }
      : {}),
  };
}

export function buildFaqJsonLd(items: SeoFaqItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

export function buildBreadcrumbJsonLd(items: SeoBreadcrumbItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      ...(item.url ? { item: item.url } : {}),
    })),
  };
}

export function buildCanonicalUrl(pathname: string, siteOrigin: string = VNSG_SITE_ORIGIN): string {
  const cleanPath = pathname.split('?')[0]?.split('#')[0]?.replace(/\/+$/, '') || '';
  if (!cleanPath || cleanPath === '/') {
    return siteOrigin;
  }
  return `${siteOrigin}${cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`}`;
}
