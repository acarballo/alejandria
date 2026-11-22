import { Controller, Get, Param, Query } from '@nestjs/common';
import type { AuthorDetail, AuthorSummaryWithCount, Paginated } from '@alejandria/shared';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { SearchPaginationQueryDto } from '../../common/dto/search-pagination-query.dto';
import { Public } from '../../common/decorators/public.decorator';
import { AuthorsService } from './authors.service';

@Controller('authors')
export class AuthorsController {
  constructor(private readonly authorsService: AuthorsService) {}

  @Public()
  @Get()
  list(@Query() query: SearchPaginationQueryDto): Promise<Paginated<AuthorSummaryWithCount>> {
    return this.authorsService.list(query);
  }

  @Public()
  @Get(':id')
  findOne(@Param('id') id: string, @Query() query: PaginationQueryDto): Promise<AuthorDetail> {
    return this.authorsService.findOne(id, query);
  }
}
