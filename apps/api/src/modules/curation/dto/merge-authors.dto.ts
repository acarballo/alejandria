import { IsArray, ArrayNotEmpty, IsString } from 'class-validator';

export class MergeAuthorsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  sourceAuthorIds: string[];
}
