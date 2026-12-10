import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import type { MetadataProviderInfo } from '@alejandria/shared';
import { Roles } from '../../common/decorators/roles.decorator';
import { UpdateMetadataProviderDto } from './dto/update-metadata-provider.dto';
import { MetadataService } from './metadata.service';

@Controller('admin/metadata')
@Roles('ADMIN')
export class MetadataController {
  constructor(private readonly metadataService: MetadataService) {}

  @Get('providers')
  providers(): MetadataProviderInfo[] {
    return this.metadataService.listProviders();
  }

  @Put('providers/:id')
  updateProvider(
    @Param('id') id: string,
    @Body() dto: UpdateMetadataProviderDto,
  ): Promise<MetadataProviderInfo> {
    return this.metadataService.updateProvider(id, dto);
  }

  @Post('providers/:id/test')
  @HttpCode(200)
  testProvider(@Param('id') id: string): Promise<{ ok: true }> {
    return this.metadataService.testProvider(id);
  }
}
