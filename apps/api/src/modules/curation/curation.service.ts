import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AuthorIssueGroup,
  AuthorIssuesResponse,
  AuthorSummaryWithCount,
} from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { MergeAuthorsDto } from './dto/merge-authors.dto';
import { UpdateAuthorDto } from './dto/update-author.dto';

const COMBINED_PATTERN = /\s(?:y|e|and|&)\s|&/i;

@Injectable()
export class CurationService {
  constructor(private readonly prisma: PrismaService) {}

  async authorIssues(): Promise<AuthorIssuesResponse> {
    const authors = await this.prisma.author.findMany({
      where: { mergedIntoId: null },
      include: { _count: { select: { books: true } } },
      orderBy: { name: 'asc' },
    });

    const summaries: AuthorSummaryWithCount[] = authors.map((author) => ({
      id: author.id,
      name: author.name,
      sortName: author.sortName,
      bookCount: author._count.books,
    }));

    const groups = new Map<string, AuthorSummaryWithCount[]>();
    for (const author of summaries) {
      if (author.bookCount === 0) continue;
      const key = looseKey(author.name);
      if (!key) continue;

      const list = groups.get(key) ?? [];
      list.push(author);
      groups.set(key, list);
    }

    const variants: AuthorIssueGroup[] = [...groups.entries()]
      .filter(([, list]) => list.length > 1)
      .map(([key, list]): AuthorIssueGroup => ({ key, reason: 'variant', authors: list }))
      .sort(
        (a, b) =>
          b.authors.length - a.authors.length || a.authors[0].name.localeCompare(b.authors[0].name),
      );

    const combined: AuthorIssueGroup[] = summaries
      .filter((author) => author.bookCount > 0 && COMBINED_PATTERN.test(author.name))
      .map((author): AuthorIssueGroup => ({
        key: `combined:${author.id}`,
        reason: 'combined',
        authors: [author],
      }));

    return { variants, combined };
  }

  async mergeAuthors(targetId: string, dto: MergeAuthorsDto): Promise<AuthorSummaryWithCount> {
    const target = await this.prisma.author.findUnique({ where: { id: targetId } });
    if (!target) {
      throw new NotFoundException('Autor no encontrado');
    }
    if (target.mergedIntoId) {
      throw new BadRequestException('El autor destino ya está fusionado en otro');
    }

    const sources = [...new Set(dto.sourceAuthorIds)].filter((id) => id !== targetId);
    if (sources.length === 0) {
      throw new BadRequestException('No hay autores que fusionar');
    }

    await this.prisma.$transaction(async (tx) => {
      for (const sourceId of sources) {
        const source = await tx.author.findUnique({ where: { id: sourceId } });
        if (!source || source.mergedIntoId) continue;

        const links = await tx.bookAuthor.findMany({ where: { authorId: sourceId } });
        for (const link of links) {
          const existing = await tx.bookAuthor.findUnique({
            where: {
              bookId_authorId_role: {
                bookId: link.bookId,
                authorId: targetId,
                role: link.role,
              },
            },
          });

          await tx.bookAuthor.delete({
            where: {
              bookId_authorId_role: {
                bookId: link.bookId,
                authorId: sourceId,
                role: link.role,
              },
            },
          });

          if (!existing) {
            await tx.bookAuthor.create({
              data: {
                bookId: link.bookId,
                authorId: targetId,
                role: link.role,
                position: link.position,
              },
            });
          }
        }

        await tx.author.update({
          where: { id: sourceId },
          data: { mergedIntoId: targetId },
        });
      }
    });

    return this.summary(targetId);
  }

  async updateAuthor(id: string, dto: UpdateAuthorDto): Promise<AuthorSummaryWithCount> {
    const author = await this.prisma.author.findUnique({ where: { id } });
    if (!author) {
      throw new NotFoundException('Autor no encontrado');
    }
    if (author.mergedIntoId) {
      throw new BadRequestException('El autor está fusionado en otro; edita el autor canónico');
    }

    const name = dto.name?.trim();
    const sortName = dto.sortName?.trim();
    if (dto.name !== undefined && !name) {
      throw new BadRequestException('El nombre no puede estar vacío');
    }

    await this.prisma.author.update({
      where: { id },
      data: {
        name: name || undefined,
        sortName: sortName || undefined,
      },
    });

    return this.summary(id);
  }

  private async summary(id: string): Promise<AuthorSummaryWithCount> {
    const author = await this.prisma.author.findUnique({
      where: { id },
      include: { _count: { select: { books: true } } },
    });

    if (!author) {
      throw new NotFoundException('Autor no encontrado');
    }

    return {
      id: author.id,
      name: author.name,
      sortName: author.sortName,
      bookCount: author._count.books,
    };
  }
}

function looseKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}
