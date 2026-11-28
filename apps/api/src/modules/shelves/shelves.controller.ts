import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import type { SessionUser, ShelfDetail, ShelfSummary } from '@alejandria/shared';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CreateShelfDto } from './dto/create-shelf.dto';
import { UpdateShelfDto } from './dto/update-shelf.dto';
import { AddBookToShelfDto } from './dto/add-book-to-shelf.dto';
import { ShelvesService } from './shelves.service';

@Controller('me/shelves')
export class ShelvesController {
  constructor(private readonly shelvesService: ShelvesService) {}

  @Get()
  list(@CurrentUser() user: SessionUser): Promise<ShelfSummary[]> {
    return this.shelvesService.list(user.id);
  }

  @Post()
  create(@CurrentUser() user: SessionUser, @Body() dto: CreateShelfDto): Promise<ShelfSummary> {
    return this.shelvesService.create(user.id, dto);
  }

  @Get('book/:bookId')
  forBook(
    @CurrentUser() user: SessionUser,
    @Param('bookId') bookId: string,
  ): Promise<ShelfSummary[]> {
    return this.shelvesService.listForBook(user.id, bookId);
  }

  @Get(':id')
  detail(
    @CurrentUser() user: SessionUser,
    @Param('id') id: string,
    @Query() query: PaginationQueryDto,
  ): Promise<ShelfDetail> {
    return this.shelvesService.detail(user.id, id, query);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: SessionUser,
    @Param('id') id: string,
    @Body() dto: UpdateShelfDto,
  ): Promise<ShelfSummary> {
    return this.shelvesService.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: SessionUser, @Param('id') id: string): Promise<void> {
    await this.shelvesService.remove(user.id, id);
  }

  @Post(':id/books')
  @HttpCode(204)
  async addBook(
    @CurrentUser() user: SessionUser,
    @Param('id') id: string,
    @Body() dto: AddBookToShelfDto,
  ): Promise<void> {
    await this.shelvesService.addBook(user.id, id, dto.bookId);
  }

  @Delete(':id/books/:bookId')
  @HttpCode(204)
  async removeBook(
    @CurrentUser() user: SessionUser,
    @Param('id') id: string,
    @Param('bookId') bookId: string,
  ): Promise<void> {
    await this.shelvesService.removeBook(user.id, id, bookId);
  }
}
