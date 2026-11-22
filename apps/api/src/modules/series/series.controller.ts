import { Controller, Get, Param, Query } from '@nestjs/common';
import type { Paginated, SeriesDetail, SeriesSummaryWithCount } from '@alejandria/shared';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { SearchPaginationQueryDto } from '../../common/dto/search-pagination-query.dto';
import { Public } from '../../common/decorators/public.decorator';
import { SeriesService } from './series.service';

@Controller('series')
export class SeriesController {
  constructor(private readonly seriesService: SeriesService) {}

  @Public()
  @Get()
  list(@Query() query: SearchPaginationQueryDto): Promise<Paginated<SeriesSummaryWithCount>> {
    return this.seriesService.list(query);
  }

  @Public()
  @Get(':id')
  findOne(@Param('id') id: string, @Query() query: PaginationQueryDto): Promise<SeriesDetail> {
    return this.seriesService.findOne(id, query);
  }
}
