import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import type { AuthorIssuesResponse, AuthorSummaryWithCount } from '@alejandria/shared';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurationService } from './curation.service';
import { MergeAuthorsDto } from './dto/merge-authors.dto';
import { UpdateAuthorDto } from './dto/update-author.dto';

@Controller('admin')
@Roles('ADMIN')
export class CurationController {
  constructor(private readonly curationService: CurationService) {}

  @Get('issues/authors')
  authorIssues(): Promise<AuthorIssuesResponse> {
    return this.curationService.authorIssues();
  }

  @Post('authors/:id/merge')
  merge(@Param('id') id: string, @Body() dto: MergeAuthorsDto): Promise<AuthorSummaryWithCount> {
    return this.curationService.mergeAuthors(id, dto);
  }

  @Patch('authors/:id')
  updateAuthor(
    @Param('id') id: string,
    @Body() dto: UpdateAuthorDto,
  ): Promise<AuthorSummaryWithCount> {
    return this.curationService.updateAuthor(id, dto);
  }
}
