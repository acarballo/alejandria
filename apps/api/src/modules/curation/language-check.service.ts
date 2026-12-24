import { ConflictException, Injectable } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import type { LanguageCheckState } from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { inspectEpubLanguage } from '../import/epub/epub-language';
import { describeLanguageIssue, normalizeDeclaredLanguages } from './language-issue';

const LANGUAGE_SCAN_CONCURRENCY = 3;
const MAX_ERRORS = 100;

@Injectable()
export class LanguageCheckService {
  private state: LanguageCheckState = createState();

  constructor(private readonly prisma: PrismaService) {}

  start(): LanguageCheckState {
    if (this.state.running) {
      throw new ConflictException('Ya hay un análisis de idiomas en curso');
    }

    this.state = {
      ...createState(),
      running: true,
      startedAt: new Date().toISOString(),
    };

    void this.run();

    return this.getState();
  }

  getState(): LanguageCheckState {
    return { ...this.state, errors: [...this.state.errors] };
  }

  private async run(): Promise<void> {
    try {
      const books = await this.prisma.book.findMany({
        select: { id: true, title: true, language: true, filePath: true },
      });
      this.state.total = books.length;
      const queue = [...books];

      const workers = Array.from(
        { length: Math.min(LANGUAGE_SCAN_CONCURRENCY, Math.max(1, queue.length)) },
        async () => {
          while (queue.length > 0) {
            const book = queue.shift();
            if (!book) break;

            try {
              const buffer = await readFile(book.filePath);
              const inspection = await inspectEpubLanguage(buffer);
              const declared = normalizeDeclaredLanguages(inspection.declared);
              const declaredLanguage = declared.length > 0 ? JSON.stringify(declared) : null;
              const checkedAt = new Date();

              await this.prisma.book.update({
                where: { id: book.id },
                data: {
                  detectedLanguage: inspection.detectedLanguage,
                  declaredLanguage,
                  languageConfidence: inspection.confidence,
                  languageCheckedAt: checkedAt,
                },
              });

              this.state.checked += 1;
              if (!inspection.detectedLanguage) this.state.inconclusive += 1;

              const detail = describeLanguageIssue({
                storedLanguage: book.language,
                declaredLanguage,
                detectedLanguage: inspection.detectedLanguage,
                languageConfidence: inspection.confidence,
                languageCheckedAt: checkedAt,
              });
              if (detail) this.state.mismatches += 1;
            } catch (error) {
              this.state.failed += 1;
              if (this.state.errors.length < MAX_ERRORS) {
                this.state.errors.push(`${book.title}: ${messageOf(error)}`);
              }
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
}

function createState(): LanguageCheckState {
  return {
    running: false,
    total: 0,
    processed: 0,
    checked: 0,
    mismatches: 0,
    inconclusive: 0,
    failed: 0,
    errors: [],
    startedAt: null,
    finishedAt: null,
    lastError: null,
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
