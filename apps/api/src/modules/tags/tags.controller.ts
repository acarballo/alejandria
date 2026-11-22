import { Controller, Get } from '@nestjs/common';
import type { TagSummaryWithCount } from '@alejandria/shared';
import { Public } from '../../common/decorators/public.decorator';
import { TagsService } from './tags.service';

@Controller('tags')
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Public()
  @Get()
  list(): Promise<TagSummaryWithCount[]> {
    return this.tagsService.list();
  }
}
