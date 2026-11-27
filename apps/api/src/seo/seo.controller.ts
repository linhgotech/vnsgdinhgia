import { Controller, Get, HttpStatus, Param } from '@nestjs/common';
import { buildSuccessEnvelope, VnsgDomainException } from '../common/envelope';
import { SeoService } from './seo.service';

@Controller('public/seo')
export class SeoController {
  constructor(private readonly seoService: SeoService) {}

  @Get('sitemap')
  public async getSitemap() {
    const entries = await this.seoService.getDynamicSitemapEntries();
    return buildSuccessEnvelope(entries);
  }

  @Get('pages/:slug')
  public async getPage(@Param('slug') slug: string) {
    const page = await this.seoService.getPageBySlug(slug);
    if (!page) {
      throw new VnsgDomainException(
        HttpStatus.NOT_FOUND,
        'SEO_PAGE_NOT_FOUND',
        'Không tìm thấy nội dung SEO tương ứng.',
      );
    }
    return buildSuccessEnvelope(page);
  }
}
