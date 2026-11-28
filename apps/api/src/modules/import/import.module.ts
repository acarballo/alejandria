import { Module } from '@nestjs/common';
import { ThemesModule } from '../themes/themes.module';
import { ImportController } from './import.controller';
import { ImportService } from './import.service';
import { NormalizeService } from './normalize.service';

@Module({
  imports: [ThemesModule],
  controllers: [ImportController],
  providers: [ImportService, NormalizeService],
  exports: [ImportService, NormalizeService],
})
export class ImportModule {}
