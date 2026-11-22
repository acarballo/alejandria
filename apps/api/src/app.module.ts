import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { StorageModule } from './modules/storage/storage.module';
import { ImportModule } from './modules/import/import.module';
import { BooksModule } from './modules/books/books.module';
import { AuthorsModule } from './modules/authors/authors.module';
import { SeriesModule } from './modules/series/series.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { TagsModule } from './modules/tags/tags.module';
import { ReadingModule } from './modules/reading/reading.module';
import { ShelvesModule } from './modules/shelves/shelves.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../../.env', '.env'],
    }),
    PrismaModule,
    StorageModule,
    AuthModule,
    UsersModule,
    ImportModule,
    BooksModule,
    AuthorsModule,
    SeriesModule,
    CategoriesModule,
    TagsModule,
    ReadingModule,
    ShelvesModule,
    HealthModule,
  ],
})
export class AppModule {}
