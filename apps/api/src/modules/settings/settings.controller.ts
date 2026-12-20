import { Body, Controller, Get, Put } from '@nestjs/common';
import type { AppSettings, StorageStatusResponse } from '@alejandria/shared';
import { Roles } from '../../common/decorators/roles.decorator';
import { SettingsService } from './settings.service';
import { UpdateSettingsDto } from './dto/update-settings.dto';

@Controller('settings')
@Roles('ADMIN')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  get(): AppSettings {
    return this.settingsService.get();
  }

  @Get('storage-status')
  storageStatus(): Promise<StorageStatusResponse> {
    return this.settingsService.checkStorage();
  }

  @Put()
  update(@Body() dto: UpdateSettingsDto): Promise<AppSettings> {
    return this.settingsService.update(dto);
  }
}
