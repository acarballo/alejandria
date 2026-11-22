import { IsOptional, IsString, MinLength } from 'class-validator';

export class UpdateSettingsDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  libraryDir?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  importDir?: string;
}
