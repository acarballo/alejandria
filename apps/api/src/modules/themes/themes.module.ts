import { Module } from '@nestjs/common';
import { AdminTagsController } from './admin-tags.controller';
import { AdminTagsService } from './admin-tags.service';
import { ThemesController } from './themes.controller';
import { ThemesService } from './themes.service';

@Module({
  controllers: [ThemesController, AdminTagsController],
  providers: [ThemesService, AdminTagsService],
  exports: [ThemesService],
})
export class ThemesModule {}
