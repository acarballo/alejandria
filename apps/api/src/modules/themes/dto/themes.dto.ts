import { IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';

export class AssignThemeMappingDto {
  @IsString()
  @IsNotEmpty()
  tagId: string;

  @IsString()
  @IsNotEmpty()
  categoryId: string;
}

export class CreateThemeCategoryDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  tagId?: string;
}
