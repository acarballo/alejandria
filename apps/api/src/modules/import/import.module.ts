import { Module } from '@nestjs/common';
import { ImportController } from './import.controller';
import { ImportService } from './import.service';
import { NormalizeService } from './normalize.service';

@Module({
  controllers: [ImportController],
  providers: [ImportService, NormalizeService],
  exports: [ImportService, NormalizeService],
})
export class ImportModule {}
