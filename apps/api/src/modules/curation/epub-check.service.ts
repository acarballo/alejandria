import { ConflictException, Injectable } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import type { EpubCheckProblem, EpubCheckState } from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { inspectEpubIntegrity } from '../import/epub/epub-integrity';

const EPUB_CHECK_CONCURRENCY = 2;
const MAX_PROBLEMS = 500;

@Injectable()
export class EpubCheckService {
  private state: EpubCheckState = createState();

  constructor(private readonly prisma: PrismaService) {}

  start(): EpubCheckState {
    if (this.state.running) {
      throw new ConflictException('Ya hay una revisión de EPUB en curso');
    }

    this.state = {
      ...createState(),
      running: true,
      startedAt: new Date().toISOString(),
    };

    void this.run();

    return this.getState();
  }

  getState(): EpubCheckState {
    return {
      ...this.state,
      problems: this.state.problems.map((problem) => ({
        ...problem,
        errors: [...problem.errors],
      })),
    };
  }

  private async run(): Promise<void> {
    try {
      const books = await this.prisma.book.findMany({
        select: { id: true, title: true, filePath: true },
        orderBy: { sortTitle: 'asc' },
      });
      this.state.total = books.length;
      const queue = [...books];

      const workers = Array.from(
        { length: Math.min(EPUB_CHECK_CONCURRENCY, Math.max(1, queue.length)) },
        async () => {
          while (queue.length > 0) {
            const book = queue.shift();
            if (!book) break;

            try {
              const buffer = await readFile(book.filePath);
              const problems = await inspectEpubIntegrity(buffer);
              if (problems.length === 0) {
                this.state.valid += 1;
              } else {
                this.recordProblem({
                  bookId: book.id,
                  title: book.title,
                  filePath: book.filePath,
                  errors: problems,
                });
              }
            } catch (error) {
              this.recordProblem({
                bookId: book.id,
                title: book.title,
                filePath: book.filePath,
                errors: [`No se pudo leer el archivo: ${messageOf(error)}`],
              });
            } finally {
              this.state.processed += 1;
            }
          }
        },
      );

      await Promise.all(workers);
    } catch (error) {
      this.state.lastError = messageOf(error);
    } finally {
      this.state.running = false;
      this.state.finishedAt = new Date().toISOString();
    }
  }

  private recordProblem(problem: EpubCheckProblem): void {
    this.state.problematic += 1;
    if (this.state.problems.length < MAX_PROBLEMS) {
      this.state.problems.push(problem);
    }
  }
}

function createState(): EpubCheckState {
  return {
    running: false,
    total: 0,
    processed: 0,
    valid: 0,
    problematic: 0,
    problems: [],
    startedAt: null,
    finishedAt: null,
    lastError: null,
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
