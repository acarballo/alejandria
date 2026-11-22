import { Controller, Get } from '@nestjs/common';
import type { LibraryStats } from '@alejandria/shared';
import { Public } from '../../common/decorators/public.decorator';
import { StatsService } from './stats.service';

@Controller('stats')
export class StatsController {
  constructor(private readonly statsService: StatsService) {}

  @Public()
  @Get()
  get(): Promise<LibraryStats> {
    return this.statsService.get();
  }
}
