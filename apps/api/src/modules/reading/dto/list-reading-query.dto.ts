import { IsEnum, IsOptional } from 'class-validator';
import { ReadingStatus } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListReadingQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(ReadingStatus)
  status?: ReadingStatus = ReadingStatus.WANT_TO_READ;
}
