import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { ReadingStatus } from '../../../generated/prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListReadingQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(ReadingStatus)
  status?: ReadingStatus = ReadingStatus.UNREAD;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  favorite?: boolean;
}
