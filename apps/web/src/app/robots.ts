import type { MetadataRoute } from 'next';
import { VNSG_DISALLOWED_ROBOT_PATHS, VNSG_SITE_ORIGIN } from '@valuos/valuation-rules';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/verify$'],
        disallow: [...VNSG_DISALLOWED_ROBOT_PATHS],
      },
      {
        userAgent: 'GPTBot',
        disallow: ['/app/', '/portal/', '/verify/', '/dashboard/', '/cases/'],
      },
    ],
    sitemap: `${VNSG_SITE_ORIGIN}/sitemap.xml`,
  };
}
