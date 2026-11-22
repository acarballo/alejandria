import { IsOptional, IsString } from 'class-validator';

export class NormalizeDto {
  @IsOptional()
  @IsString()
  path?: string;
}
