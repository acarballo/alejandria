import { IsNotEmpty, IsString } from 'class-validator';

export class AddBookToShelfDto {
  @IsString()
  @IsNotEmpty()
  bookId: string;
}
