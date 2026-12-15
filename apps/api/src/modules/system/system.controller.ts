import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import type { ApiAccessCheck, ApiAccessInfo, OpdsCheck, UpdateInfo } from '@alejandria/shared';
import { Roles } from '../../common/decorators/roles.decorator';
import { SystemService } from './system.service';

@Controller('admin/system')
@Roles('ADMIN')
export class SystemController {
  constructor(private readonly systemService: SystemService) {}

  @Get('api-access')
  info(): ApiAccessInfo {
    return this.systemService.info();
  }

  @Post('api-access/check')
  @HttpCode(200)
  check(): Promise<ApiAccessCheck> {
    return this.systemService.checkApiAccess();
  }

  @Get('update')
  update(): Promise<UpdateInfo> {
    return this.systemService.updateInfo();
  }

  @Post('update/check')
  @HttpCode(200)
  checkForUpdates(): Promise<UpdateInfo> {
    return this.systemService.checkForUpdates();
  }

  @Post('opds/check')
  @HttpCode(200)
  checkOpds(): Promise<OpdsCheck> {
    return this.systemService.checkOpds();
  }
}
