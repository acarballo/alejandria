import { Body, Controller, Delete, Get, HttpCode, Param, Put, Query } from '@nestjs/common';
import type { Paginated, ReadingBook, ReadingProgress, SessionUser } from '@alejandria/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ListReadingQueryDto } from './dto/list-reading-query.dto';
import { UpdateReadingDto } from './dto/update-reading.dto';
import { ReadingService } from './reading.service';

@Controller('me/reading')
export class ReadingController {
  constructor(private readonly readingService: ReadingService) {}

  @Get()
  list(
    @CurrentUser() user: SessionUser,
    @Query() query: ListReadingQueryDto,
  ): Promise<Paginated<ReadingBook>> {
    return this.readingService.list(user.id, query);
  }

  @Get(':bookId')
  get(
    @CurrentUser() user: SessionUser,
    @Param('bookId') bookId: string,
  ): Promise<ReadingProgress | null> {
    return this.readingService.get(user.id, bookId);
  }

  @Put(':bookId')
  update(
    @CurrentUser() user: SessionUser,
    @Param('bookId') bookId: string,
    @Body() dto: UpdateReadingDto,
  ): Promise<ReadingProgress> {
    return this.readingService.update(user.id, bookId, dto);
  }

  @Delete(':bookId')
  @HttpCode(204)
  async remove(@CurrentUser() user: SessionUser, @Param('bookId') bookId: string): Promise<void> {
    await this.readingService.remove(user.id, bookId);
  }
}
