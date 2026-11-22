import { Module } from '@nestjs/common';
import { BooksController } from './books.controller';
import { BooksService } from './books.service';
import { LanguagesController } from './languages.controller';

@Module({
  controllers: [BooksController, LanguagesController],
  providers: [BooksService],
  exports: [BooksService],
})
export class BooksModule {}
