import { Controller, Delete, Get, Param, Query } from '@nestjs/common';
import type { AdminTagDetail, TagDeletionResult } from '@alejandria/shared';
import { Roles } from '../../common/decorators/roles.decorator';
import { AdminTagsService } from './admin-tags.service';

@Controller('admin/tags')
@Roles('ADMIN')
export class AdminTagsController {
  constructor(private readonly adminTagsService: AdminTagsService) {}

  @Get(':tagId/books')
  books(@Param('tagId') tagId: string): Promise<AdminTagDetail> {
    return this.adminTagsService.getTagDetail(tagId);
  }

  @Delete(':tagId')
  remove(
    @Param('tagId') tagId: string,
    @Query('cleanEpubs') cleanEpubs?: string,
  ): Promise<TagDeletionResult> {
    return this.adminTagsService.deleteTag(tagId, cleanEpubs === 'true');
  }
}
