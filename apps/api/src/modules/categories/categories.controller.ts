import { Controller, Get } from '@nestjs/common';
import type { CategorySummaryWithCount } from '@alejandria/shared';
import { Public } from '../../common/decorators/public.decorator';
import { CategoriesService } from './categories.service';

@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Public()
  @Get()
  list(): Promise<CategorySummaryWithCount[]> {
    return this.categoriesService.list();
  }
}
