import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorsModule } from '../authors/authors.module';
import { BooksModule } from '../books/books.module';
import { CategoriesModule } from '../categories/categories.module';
import { SeriesModule } from '../series/series.module';
import { TagsModule } from '../tags/tags.module';
import { OpdsAuthGuard } from './opds-auth.guard';
import { OpdsController } from './opds.controller';
import { OpdsService } from './opds.service';

@Module({
  imports: [AuthModule, BooksModule, AuthorsModule, SeriesModule, CategoriesModule, TagsModule],
  controllers: [OpdsController],
  providers: [OpdsService, OpdsAuthGuard],
})
export class OpdsModule {}
