import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { ImportJob } from '../../generated/prisma/client';
import type {
  ImportScanResult,
  ImportWatcherState,
  NormalizePlan,
  NormalizeState,
  RescanState,
  SessionUser,
} from '@alejandria/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ImportService } from './import.service';
import { NormalizeService } from './normalize.service';
import { StartRescanDto } from './dto/start-rescan.dto';
import { NormalizeDto } from './dto/normalize.dto';

const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

@Controller('import')
export class ImportController {
  constructor(
    private readonly importService: ImportService,
    private readonly normalizeService: NormalizeService,
  ) {}

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES },
      fileFilter: (_request, file, callback) => {
        const allowed =
          /\.epub$/i.test(file.originalname) || file.mimetype === 'application/epub+zip';
        callback(
          allowed ? null : new BadRequestException('Solo se admiten ficheros .epub'),
          allowed,
        );
      },
    }),
  )
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: SessionUser,
  ): Promise<{ queued: true; fileName: string }> {
    if (!file) {
      throw new BadRequestException('Falta el fichero (campo "file")');
    }

    if (user.role !== 'ADMIN' && !user.canUpload) {
      throw new ForbiddenException('No tienes permiso para subir EPUB');
    }

    const fileName = await this.importService.saveUploadToImportDir(file.buffer, file.originalname);
    await this.importService.scanLibrary();

    return { queued: true, fileName };
  }

  @Roles('ADMIN')
  @Get('jobs')
  jobs(): Promise<ImportJob[]> {
    return this.importService.listJobs();
  }

  @Roles('ADMIN')
  @Get('watcher')
  watcher(): ImportWatcherState {
    return this.importService.getWatcherState();
  }

  @Roles('ADMIN')
  @Post('scan')
  @HttpCode(202)
  scan(): Promise<ImportScanResult> {
    return this.importService.scanLibrary();
  }

  @Roles('ADMIN')
  @Post('rescan')
  @HttpCode(202)
  startRescan(@CurrentUser() user: SessionUser, @Body() dto: StartRescanDto): RescanState {
    return this.importService.startRescan(dto.path, user.id);
  }

  @Roles('ADMIN')
  @Get('rescan')
  rescan(): RescanState {
    return this.importService.getRescanState();
  }

  @Roles('ADMIN')
  @Post('normalize/preview')
  @HttpCode(200)
  normalizePreview(@Body() dto: NormalizeDto): Promise<NormalizePlan> {
    return this.normalizeService.preview(dto.path);
  }

  @Roles('ADMIN')
  @Post('normalize/apply')
  @HttpCode(202)
  normalizeApply(@Body() dto: NormalizeDto): NormalizeState {
    return this.normalizeService.start(dto.path);
  }

  @Roles('ADMIN')
  @Get('normalize')
  normalizeState(): NormalizeState {
    return this.normalizeService.getState();
  }
}
