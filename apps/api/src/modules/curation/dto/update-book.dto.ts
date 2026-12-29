import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class UpdateBookDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  title?: string;

  @IsOptional()
  @IsString()
  subtitle?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  originalTitle?: string | null;

  @IsOptional()
  @IsString()
  isbn13?: string | null;

  @IsOptional()
  @IsString()
  language?: string | null;

  @IsOptional()
  @IsString()
  publisher?: string | null;

  @IsOptional()
  @IsString()
  publishedDate?: string | null;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  pageCount?: number | null;

  @IsOptional()
  @IsString()
  seriesId?: string | null;

  @IsOptional()
  @IsString()
  seriesName?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  seriesIndex?: number | null;
}
