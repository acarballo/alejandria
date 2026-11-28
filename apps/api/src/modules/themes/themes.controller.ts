import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import type { AdminCategoryDetail, ThemesAdminResponse, ThemeSyncResult } from '@alejandria/shared';
import { Roles } from '../../common/decorators/roles.decorator';
import { AssignThemeMappingDto, CreateThemeCategoryDto } from './dto/themes.dto';
import { ThemesService } from './themes.service';

@Controller('admin/themes')
@Roles('ADMIN')
export class ThemesController {
  constructor(private readonly themesService: ThemesService) {}

  @Get()
  get(): Promise<ThemesAdminResponse> {
    return this.themesService.getAdmin();
  }

  @Get('categories/:categoryId')
  category(@Param('categoryId') categoryId: string): Promise<AdminCategoryDetail> {
    return this.themesService.getCategoryDetail(categoryId);
  }

  @Post('sync')
  sync(): Promise<ThemeSyncResult> {
    return this.themesService.syncAll();
  }

  @Post('mappings')
  async assign(@Body() dto: AssignThemeMappingDto): Promise<ThemesAdminResponse> {
    await this.themesService.assignMapping(dto.tagId, dto.categoryId);
    return this.themesService.getAdmin();
  }

  @Post('categories')
  async create(@Body() dto: CreateThemeCategoryDto): Promise<ThemesAdminResponse> {
    await this.themesService.createCategory(dto.name, dto.code, dto.tagId);
    return this.themesService.getAdmin();
  }
}
