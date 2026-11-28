import { IsIn } from 'class-validator';
import { THEME_IDS, type ThemeId } from '@alejandria/shared';

export class UpdatePreferencesDto {
  @IsIn([...THEME_IDS])
  theme: ThemeId;
}
