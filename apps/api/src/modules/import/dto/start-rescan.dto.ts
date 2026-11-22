import { IsOptional, IsString } from 'class-validator';

export class StartRescanDto {
  @IsOptional()
  @IsString()
  path?: string;
}
