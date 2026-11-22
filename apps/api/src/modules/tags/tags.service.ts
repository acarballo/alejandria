import { Injectable } from '@nestjs/common';
import type { TagSummaryWithCount } from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class TagsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<TagSummaryWithCount[]> {
    const tags = await this.prisma.tag.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { books: true } } },
    });

    return tags.map((tag) => ({
      id: tag.id,
      name: tag.name,
      slug: tag.slug,
      bookCount: tag._count.books,
    }));
  }
}
