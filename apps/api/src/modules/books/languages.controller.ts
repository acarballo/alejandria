import { Controller, Get } from '@nestjs/common';
import type { LanguageOption } from '@alejandria/shared';
import { Public } from '../../common/decorators/public.decorator';
import { BooksService } from './books.service';

@Controller('languages')
export class LanguagesController {
  constructor(private readonly booksService: BooksService) {}

  @Public()
  @Get()
  list(): Promise<LanguageOption[]> {
    return this.booksService.languages();
  }
}
