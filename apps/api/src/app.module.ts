import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { StorageModule } from './modules/storage/storage.module';
import { SettingsModule } from './modules/settings/settings.module';
import { ImportModule } from './modules/import/import.module';
import { BooksModule } from './modules/books/books.module';
import { AuthorsModule } from './modules/authors/authors.module';
import { SeriesModule } from './modules/series/series.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { TagsModule } from './modules/tags/tags.module';
import { ReadingModule } from './modules/reading/reading.module';
import { ShelvesModule } from './modules/shelves/shelves.module';
import { StatsModule } from './modules/stats/stats.module';
import { CurationModule } from './modules/curation/curation.module';
import { ThemesModule } from './modules/themes/themes.module';
import { OpdsModule } from './modules/opds/opds.module';
import { MetadataModule } from './modules/metadata/metadata.module';
import { SystemModule } from './modules/system/system.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../../.env', '.env'],
    }),
    PrismaModule,
    SettingsModule,
    StorageModule,
    AuthModule,
    UsersModule,
    ThemesModule,
    ImportModule,
    BooksModule,
    AuthorsModule,
    SeriesModule,
    CategoriesModule,
    TagsModule,
    ReadingModule,
    ShelvesModule,
    StatsModule,
    CurationModule,
    OpdsModule,
    MetadataModule,
    SystemModule,
    HealthModule,
  ],
})
export class AppModule {}
