import type { MetadataImportField } from '@alejandria/shared';
import { ArrayNotEmpty, IsArray, IsIn, IsString, MinLength } from 'class-validator';

export const IMPORTABLE_METADATA_FIELDS: MetadataImportField[] = [
  'title',
  'subtitle',
  'originalTitle',
  'authors',
  'seriesName',
  'seriesIndex',
  'publisher',
  'publishedDate',
  'pageCount',
  'language',
  'description',
  'rating',
  'ratingCount',
  'coverUrl',
];

export class ImportBookMetadataDto {
  @IsString()
  @MinLength(1)
  provider!: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @IsIn(IMPORTABLE_METADATA_FIELDS, { each: true })
  fields!: MetadataImportField[];
}
