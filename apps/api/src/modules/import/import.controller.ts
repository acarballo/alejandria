import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { ImportJob } from '@prisma/client';
import type { RescanState, SessionUser } from '@alejandria/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ImportService } from './import.service';
import { StartRescanDto } from './dto/start-rescan.dto';

const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

@Controller('import')
@Roles('ADMIN')
export class ImportController {
  constructor(private readonly importService: ImportService) {}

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
  ): Promise<ImportJob> {
    if (!file) {
      throw new BadRequestException('Falta el fichero (campo "file")');
    }

    const job = await this.importService.importUpload(file, user.id);
    if (job.status === 'FAILED') {
      throw new BadRequestException(job.message ?? 'La importación ha fallado');
    }

    return job;
  }

  @Get('jobs')
  jobs(): Promise<ImportJob[]> {
    return this.importService.listJobs();
  }

  @Post('scan')
  @HttpCode(202)
  scan(): Promise<{ total: number; queued: number }> {
    return this.importService.scanLibrary();
  }

  @Post('rescan')
  @HttpCode(202)
  startRescan(@CurrentUser() user: SessionUser, @Body() dto: StartRescanDto): RescanState {
    return this.importService.startRescan(dto.path, user.id);
  }

  @Get('rescan')
  rescan(): RescanState {
    return this.importService.getRescanState();
  }
}
