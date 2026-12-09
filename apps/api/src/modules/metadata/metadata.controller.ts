import { Body, Controller, Get, Param, Put } from '@nestjs/common';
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
}
