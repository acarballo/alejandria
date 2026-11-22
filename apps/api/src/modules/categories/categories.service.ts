import { Injectable } from '@nestjs/common';
import type { CategorySummaryWithCount } from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<CategorySummaryWithCount[]> {
    const categories = await this.prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { books: true } } },
    });

    return categories.map((category) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      code: category.code,
      parentId: category.parentId,
      standard: category.standard,
      bookCount: category._count.books,
    }));
  }
}
