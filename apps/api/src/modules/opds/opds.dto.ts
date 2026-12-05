import { IsOptional, IsString } from 'class-validator';
import { SearchPaginationQueryDto } from '../../common/dto/search-pagination-query.dto';
import { ListBooksQueryDto } from '../books/dto/list-books-query.dto';

export class OpdsBooksQueryDto extends ListBooksQueryDto {
  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsString()
  searchTerms?: string;

  @IsOptional()
  @IsString()
  query?: string;
}

export class OpdsNavigationQueryDto extends SearchPaginationQueryDto {
  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsString()
  searchTerms?: string;
}
