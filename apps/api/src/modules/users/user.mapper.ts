import type { User } from '../../generated/prisma/client';
import type { SessionUser } from '@alejandria/shared';

export function toSessionUser(user: User): SessionUser {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    role: user.role as SessionUser['role'],
    canUpload: user.canUpload,
    theme: user.theme === 'dark' ? 'dark' : 'light',
  };
}
