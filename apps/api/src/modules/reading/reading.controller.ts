import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import type { ReadingProgress, SessionUser } from '@alejandria/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ReadingService } from './reading.service';
import { UpdateReadingDto } from './dto/update-reading.dto';

@Controller('me/reading')
export class ReadingController {
  constructor(private readonly readingService: ReadingService) {}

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
}
