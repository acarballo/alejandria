import { IsBoolean, IsOptional, IsString, MinLength } from 'class-validator';

export class UpdateMetadataProviderDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(1)
  apiToken?: string;

  @IsOptional()
  @IsBoolean()
  clearToken?: boolean;
}
