import { Type } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { ReadingStatus } from '@prisma/client';

export class UpdateReadingDto {
  @IsOptional()
  @IsString()
  cfi?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  percentage?: number;

  @IsOptional()
  @IsEnum(ReadingStatus)
  status?: ReadingStatus;
}
